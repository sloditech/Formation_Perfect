#!/usr/bin/env python3
"""
Debug script to identify the specific cause of 403 Forbidden errors on video endpoints
"""

import requests
import json
import time

# Get backend URL from frontend .env file
def get_backend_url():
    try:
        with open('/app/frontend/.env', 'r') as f:
            for line in f:
                if line.startswith('REACT_APP_BACKEND_URL='):
                    return line.split('=', 1)[1].strip()
    except:
        pass
    return "http://localhost:8001"

BASE_URL = get_backend_url() + "/api"
print(f"Debugging video 403 errors at: {BASE_URL}")

def make_request(method, endpoint, data=None, files=None, headers=None, token=None, form_data=False):
    """Helper function to make HTTP requests"""
    url = f"{BASE_URL}{endpoint}"
    
    if headers is None:
        headers = {}
    
    if token:
        headers["Authorization"] = f"Bearer {token}"
    
    try:
        if method.upper() == "GET":
            response = requests.get(url, headers=headers, timeout=15)
        elif method.upper() == "POST":
            if files:
                response = requests.post(url, data=data, files=files, headers=headers, timeout=15)
            elif form_data:
                response = requests.post(url, data=data, headers=headers, timeout=15)
            else:
                headers["Content-Type"] = "application/json"
                response = requests.post(url, json=data, headers=headers, timeout=15)
        
        return response
    except requests.exceptions.RequestException as e:
        print(f"Request failed: {e}")
        return None

def debug_specific_lesson():
    """Debug the specific lesson ID that's causing 403 errors"""
    
    # The lesson ID from the logs that's causing 403 errors
    problematic_lesson_id = "65a9702c-4ae4-4240-961c-56dd313a91a2"
    
    print(f"\n=== DEBUGGING LESSON {problematic_lesson_id} ===")
    
    # First, let's create a test user to get a valid token
    timestamp = int(time.time())
    test_user = {
        "email": f"debug.user.{timestamp}@test.com",
        "password": "DebugPass123!",
        "name": "Debug User",
        "role": "student"
    }
    
    print("\n1. Creating test user...")
    response = make_request("POST", "/register", test_user)
    if response and response.status_code == 200:
        print("✅ Test user created")
    else:
        print(f"❌ Failed to create test user: {response.status_code if response else 'No response'}")
        return
    
    # Login to get token
    login_data = {"email": test_user["email"], "password": test_user["password"]}
    response = make_request("POST", "/login", login_data)
    if response and response.status_code == 200:
        token = response.json().get("access_token")
        print("✅ Test user logged in")
    else:
        print(f"❌ Failed to login: {response.status_code if response else 'No response'}")
        return
    
    print(f"\n2. Testing access to problematic lesson {problematic_lesson_id}...")
    
    # Try to access the video directly
    response = make_request("GET", f"/lessons/{problematic_lesson_id}/video", token=token)
    print(f"   Direct video access: {response.status_code if response else 'No response'}")
    if response:
        print(f"   Response: {response.text[:200]}...")
    
    # Let's try to find which course this lesson belongs to
    print(f"\n3. Searching for the lesson in available courses...")
    
    # Get all available courses
    response = make_request("GET", "/courses/available", token=token)
    if response and response.status_code == 200:
        courses = response.json()
        print(f"   Found {len(courses)} available courses")
        
        # Check each course for lessons
        for course in courses:
            course_id = course.get('id')
            print(f"\n   Checking course: {course.get('title')} ({course_id})")
            
            # Get lessons for this course
            lessons_response = make_request("GET", f"/courses/{course_id}/lessons", token=token)
            if lessons_response and lessons_response.status_code == 200:
                lessons = lessons_response.json()
                print(f"      Found {len(lessons)} lessons")
                
                # Check if our problematic lesson is in this course
                for lesson in lessons:
                    if lesson.get('id') == problematic_lesson_id:
                        print(f"      🎯 FOUND PROBLEMATIC LESSON!")
                        print(f"         Title: {lesson.get('title')}")
                        print(f"         Course ID: {lesson.get('course_id')}")
                        print(f"         Video filename: {lesson.get('video_filename')}")
                        print(f"         Video data: {'Present' if lesson.get('video_data') else 'None'}")
                        print(f"         Video type: {lesson.get('video_type')}")
                        
                        # Now try to enroll in this course
                        print(f"\n   4. Enrolling in course {course_id}...")
                        enroll_response = make_request("POST", f"/courses/{course_id}/enroll", token=token)
                        if enroll_response and enroll_response.status_code == 200:
                            print("      ✅ Enrolled successfully")
                            
                            # Now try to access the video again
                            print(f"\n   5. Testing video access after enrollment...")
                            video_response = make_request("GET", f"/lessons/{problematic_lesson_id}/video", token=token)
                            print(f"      Video access after enrollment: {video_response.status_code if video_response else 'No response'}")
                            if video_response:
                                print(f"      Response: {video_response.text[:200]}...")
                                if video_response.status_code == 403:
                                    print("      🔍 STILL GETTING 403 AFTER ENROLLMENT!")
                                    print("      This suggests an issue with the authorization logic")
                                elif video_response.status_code == 200:
                                    print("      ✅ Video access works after enrollment")
                                    print(f"      Content-Type: {video_response.headers.get('content-type')}")
                        else:
                            print(f"      ❌ Enrollment failed: {enroll_response.status_code if enroll_response else 'No response'}")
                            if enroll_response:
                                print(f"      Error: {enroll_response.text}")
                        
                        return  # Found the lesson, exit
            elif lessons_response and lessons_response.status_code == 403:
                print(f"      ❌ Access denied to course lessons (not enrolled)")
            else:
                print(f"      ❌ Failed to get lessons: {lessons_response.status_code if lessons_response else 'No response'}")
    else:
        print(f"   ❌ Failed to get available courses: {response.status_code if response else 'No response'}")
    
    print(f"\n❌ Could not find lesson {problematic_lesson_id} in any available course")

def debug_lesson_model_validation():
    """Debug the Pydantic validation error for lessons"""
    
    print(f"\n=== DEBUGGING LESSON MODEL VALIDATION ===")
    
    # Create a teacher to access all lessons
    timestamp = int(time.time())
    teacher_user = {
        "email": f"debug.teacher.{timestamp}@test.com",
        "password": "TeacherPass123!",
        "name": "Debug Teacher",
        "role": "teacher"
    }
    
    print("\n1. Creating debug teacher...")
    response = make_request("POST", "/register", teacher_user)
    if response and response.status_code == 200:
        print("✅ Debug teacher created")
    else:
        print(f"❌ Failed to create teacher: {response.status_code if response else 'No response'}")
        return
    
    # Login teacher
    login_data = {"email": teacher_user["email"], "password": teacher_user["password"]}
    response = make_request("POST", "/login", login_data)
    if response and response.status_code == 200:
        teacher_token = response.json().get("access_token")
        print("✅ Debug teacher logged in")
    else:
        print(f"❌ Failed to login teacher: {response.status_code if response else 'No response'}")
        return
    
    print(f"\n2. Getting teacher's courses...")
    response = make_request("GET", "/courses", token=teacher_token)
    if response and response.status_code == 200:
        courses = response.json()
        print(f"   Teacher has {len(courses)} courses")
        
        for course in courses:
            course_id = course.get('id')
            print(f"\n   Checking lessons in course: {course.get('title')}")
            
            # Try to get lessons - this might trigger the validation error
            lessons_response = make_request("GET", f"/courses/{course_id}/lessons", token=teacher_token)
            if lessons_response and lessons_response.status_code == 200:
                lessons = lessons_response.json()
                print(f"      ✅ Successfully got {len(lessons)} lessons")
                
                # Check each lesson for missing fields
                for lesson in lessons:
                    lesson_id = lesson.get('id')
                    title = lesson.get('title', 'No title')
                    video_filename = lesson.get('video_filename')
                    video_data = lesson.get('video_data')
                    
                    if not video_filename and not video_data:
                        print(f"      ⚠️  Lesson {lesson_id} ({title}) has no video data!")
                    elif not video_filename:
                        print(f"      ⚠️  Lesson {lesson_id} ({title}) missing video_filename (legacy format)")
                    else:
                        print(f"      ✅ Lesson {lesson_id} ({title}) has video_filename: {video_filename}")
            else:
                print(f"      ❌ Failed to get lessons: {lessons_response.status_code if lessons_response else 'No response'}")
                if lessons_response:
                    print(f"      Error: {lessons_response.text}")
    else:
        print(f"   ❌ Failed to get teacher courses: {response.status_code if response else 'No response'}")

if __name__ == "__main__":
    print("🔍 Starting debug session for video 403 errors...")
    debug_specific_lesson()
    debug_lesson_model_validation()
    print("\n🔍 Debug session complete.")