#!/usr/bin/env python3
"""
Cleanup script for invalid progress data
Removes progress records with null lesson_id and other data integrity issues
"""

import asyncio
import os
from motor.motor_asyncio import AsyncIOMotorClient

async def cleanup_invalid_progress():
    """Clean up invalid progress records"""
    
    # Get MongoDB URL from environment
    mongo_url = os.environ.get('MONGO_URL', 'mongodb://localhost:27017/online_learning_platform')
    
    # Connect to database
    client = AsyncIOMotorClient(mongo_url)
    db = client.get_default_database()
    
    print("🔍 Starting data cleanup...")
    
    # 1. Find and remove progress records with null lesson_id
    null_lesson_progress = await db.progress.find({"lesson_id": None}).to_list(length=None)
    print(f"Found {len(null_lesson_progress)} progress records with null lesson_id")
    
    if null_lesson_progress:
        result = await db.progress.delete_many({"lesson_id": None})
        print(f"✅ Deleted {result.deleted_count} invalid progress records with null lesson_id")
    
    # 2. Find and remove progress records with null student_id
    null_student_progress = await db.progress.find({"student_id": None}).to_list(length=None)
    print(f"Found {len(null_student_progress)} progress records with null student_id")
    
    if null_student_progress:
        result = await db.progress.delete_many({"student_id": None})
        print(f"✅ Deleted {result.deleted_count} invalid progress records with null student_id")
    
    # 3. Find and remove progress records with null course_id
    null_course_progress = await db.progress.find({"course_id": None}).to_list(length=None)
    print(f"Found {len(null_course_progress)} progress records with null course_id")
    
    if null_course_progress:
        result = await db.progress.delete_many({"course_id": None})
        print(f"✅ Deleted {result.deleted_count} invalid progress records with null course_id")
    
    # 4. Find orphaned progress records (lesson_id doesn't exist)
    print("\n🔍 Checking for orphaned progress records...")
    all_progress = await db.progress.find({}).to_list(length=None)
    orphaned_count = 0
    
    for progress in all_progress:
        if progress.get('lesson_id'):
            lesson_exists = await db.lessons.find_one({"id": progress['lesson_id']})
            if not lesson_exists:
                await db.progress.delete_one({"_id": progress["_id"]})
                orphaned_count += 1
    
    if orphaned_count > 0:
        print(f"✅ Deleted {orphaned_count} orphaned progress records (lesson no longer exists)")
    else:
        print("✅ No orphaned progress records found")
    
    # 5. Summary statistics
    print(f"\n📊 POST-CLEANUP STATISTICS:")
    total_progress = await db.progress.count_documents({})
    total_courses = await db.courses.count_documents({})
    total_chapters = await db.chapters.count_documents({})
    total_lessons = await db.lessons.count_documents({})
    
    print(f"   • Total courses: {total_courses}")
    print(f"   • Total chapters: {total_chapters}")
    print(f"   • Total lessons: {total_lessons}")
    print(f"   • Total valid progress records: {total_progress}")
    
    client.close()
    print("🎉 Data cleanup completed successfully!")

if __name__ == "__main__":
    asyncio.run(cleanup_invalid_progress())