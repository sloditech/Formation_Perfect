from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response, StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timedelta
import jwt
import hashlib
import base64
from enum import Enum
import secrets
import string
import aiofiles
import shutil
import time

# Import du service d'email SendGrid
from email_service import send_reset_email, send_welcome_email, send_teacher_pending_email, send_teacher_approved_email, send_teacher_rejected_email, send_purchase_approved_email, send_purchase_rejected_email, EmailDeliveryError

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Répertoire pour stocker les vidéos
UPLOAD_DIR = ROOT_DIR / "uploads" / "videos"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Monter les fichiers statiques pour servir les vidéos
app.mount("/api/videos", StaticFiles(directory=str(UPLOAD_DIR)), name="videos")

# JWT settings
SECRET_KEY = "your-secret-key-here"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 1440  # 24 hours instead of 30 minutes

security = HTTPBearer(auto_error=False)

# User role enum
class UserRole(str, Enum):
    STUDENT = "student"
    TEACHER = "teacher"
    ADMIN = "admin"

# User status enum
class UserStatus(str, Enum):
    PENDING = "pending"      # En attente de validation
    ACTIVE = "active"        # Compte actif
    REJECTED = "rejected"    # Compte refusé

# Models
class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: str
    password: str  # Will be hashed
    name: str
    first_name: str = ""  # Prénom
    roles: List[UserRole] = [UserRole.STUDENT]  # Support multi-rôles
    role: Optional[UserRole] = None  # Gardé pour rétrocompatibilité
    status: UserStatus = UserStatus.ACTIVE  # Statut par défaut
    profile_picture: str = ""  # Photo de profil en base64
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class UserCreate(BaseModel):
    email: str
    password: str
    name: str
    first_name: str = ""
    role: UserRole  # Interface garde le rôle unique pour simplicité

class UserLogin(BaseModel):
    email: str
    password: str

class AddRoleRequest(BaseModel):
    email: str
    password: str
    role: UserRole

class UserProfileUpdate(BaseModel):
    name: str
    first_name: str
    email: str
    profile_picture: str = ""  # Base64 encoded image

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    email: str
    reset_code: str
    new_password: str

class PasswordResetToken(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: str
    reset_code: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime = Field(default_factory=lambda: datetime.utcnow() + timedelta(hours=1))
    used: bool = False

class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    first_name: str
    roles: List[UserRole] = []  # Support multi-rôles
    role: Optional[UserRole] = None  # Rôle principal pour rétrocompatibilité
    status: UserStatus
    profile_picture: str = ""
    created_at: datetime = None
    updated_at: datetime = None

class Course(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    description: str
    teacher_id: str
    # Freemium pricing fields
    full_price: float = 75.0  # Prix complet de la formation (par défaut 75$)
    chapter_price: float = 15.0  # Prix par chapitre (par défaut 15$)
    is_free: bool = False  # Si True, toute la formation est gratuite
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class CourseCreate(BaseModel):
    title: str
    description: str

class Chapter(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    course_id: str  # Formation qui contient ce chapitre
    title: str
    description: str
    order: int  # Ordre d'affichage dans la formation
    # Freemium fields
    is_free: bool = False  # Si True, ce chapitre est gratuit (par défaut premier chapitre = gratuit)
    price: float = 15.0  # Prix de ce chapitre spécifiquement
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class ChapterCreate(BaseModel):
    title: str
    description: str
    order: int

class Lesson(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    chapter_id: str  # Chapitre qui contient ce cours/leçon
    course_id: str   # Formation pour référence rapide 
    title: str
    description: str
    # Nouveaux champs pour le stockage fichier
    video_filename: Optional[str] = None  # Nom du fichier vidéo sur disque
    video_size: Optional[int] = 0  # Taille du fichier en bytes
    # Ancien champ pour compatibilité
    video_data: Optional[str] = None  # Base64 encoded video (ancien système)
    video_type: str  # MIME type
    order: int
    created_at: datetime = Field(default_factory=datetime.utcnow)

class LessonCreate(BaseModel):
    title: str
    description: str
    order: int

class Progress(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    student_id: str
    lesson_id: str
    chapter_id: str  # Chapitre contenant le cours
    course_id: str   # Formation pour référence rapide
    watched: bool = False
    watch_time: float = 0.0  # seconds
    total_duration: float = 0.0  # total video duration
    watch_percentage: float = 0.0  # percentage watched
    completed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class CourseCompletion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    student_id: str
    course_id: str
    total_lessons: int = 0
    completed_lessons: int = 0
    completion_percentage: float = 0.0
    total_watch_time: float = 0.0
    completed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class Comment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    lesson_id: str
    course_id: str
    user_id: str
    user_name: str
    user_role: UserRole
    content: str
    parent_id: Optional[str] = None  # Pour les réponses aux commentaires
    likes_count: int = 0
    created_at: datetime = Field(default_factory=datetime.utcnow)

class CommentCreate(BaseModel):
    content: str
    parent_id: Optional[str] = None  # Pour créer une réponse

class CommentLike(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    comment_id: str
    user_id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class Notification(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str  # Destinataire de la notification
    type: str  # "comment", "reply", "like"
    title: str
    message: str
    related_id: str  # ID du commentaire/cours concerné
    related_type: str  # "comment", "lesson", "course"
    from_user_id: str  # Utilisateur qui a déclenché la notification
    from_user_name: str
    read: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

class NotificationSettings(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    comments_notifications: bool = True
    replies_notifications: bool = True
    likes_notifications: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class Quiz(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    lesson_id: str
    course_id: str
    teacher_id: str
    title: str
    questions: List[dict]  # List of question objects
    created_at: datetime = Field(default_factory=datetime.utcnow)

class QuizCreate(BaseModel):
    title: str
    questions: List[dict]

class QuizAttempt(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    quiz_id: str
    lesson_id: str
    course_id: str
    student_id: str
    answers: List[dict]
    score: float = 0.0
    max_score: float = 0.0
    percentage: float = 0.0
    completed_at: datetime = Field(default_factory=datetime.utcnow)

class Enrollment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    student_id: str
    course_id: str
    enrolled_at: datetime = Field(default_factory=datetime.utcnow)

# Freemium System Models
class PaymentMethod(str, Enum):
    CASH = "cash"  # Paiement en espèces
    ORANGE_MONEY = "orange_money"  # Orange Money
    MPESA = "mpesa"  # M-Pesa
    OTHER_MOBILE = "other_mobile"  # Autres solutions mobiles

class PaymentStatus(str, Enum):
    PENDING = "pending"  # En attente de validation
    APPROVED = "approved"  # Approuvé par admin
    REJECTED = "rejected"  # Rejeté par admin

class PurchaseType(str, Enum):
    CHAPTER = "chapter"  # Achat d'un chapitre unique
    FULL_COURSE = "full_course"  # Achat de toute la formation

class Purchase(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    student_id: str
    course_id: str
    chapter_id: Optional[str] = None  # Si achat d'un chapitre spécifique
    purchase_type: PurchaseType
    amount: float  # Montant payé
    status: PaymentStatus = PaymentStatus.PENDING
    created_at: datetime = Field(default_factory=datetime.utcnow)
    approved_at: Optional[datetime] = None
    approved_by: Optional[str] = None  # ID de l'admin qui a validé

class PaymentTransaction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    purchase_id: str
    student_id: str
    payment_method: PaymentMethod
    # Détails du paiement soumis par l'étudiant
    phone_number: str = ""  # Numéro de téléphone pour mobile money
    transaction_reference: str = ""  # Référence de transaction
    proof_image: str = ""  # Image de preuve en base64
    notes: str = ""  # Notes additionnelles
    # Validation par admin
    admin_notes: str = ""  # Notes de l'admin
    validated_by: Optional[str] = None  # ID de l'admin
    validated_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

class PaymentSubmission(BaseModel):
    course_id: str
    chapter_id: Optional[str] = None  # None = achat formation complète
    payment_method: PaymentMethod
    phone_number: str = ""
    transaction_reference: str = ""
    proof_image: str = ""  # Base64 image
    notes: str = ""

class CourseAccess(BaseModel):
    """Modèle pour représenter l'accès d'un étudiant à un cours"""
    course_id: str
    student_id: str
    has_full_access: bool = False  # Accès à toute la formation
    accessible_chapters: List[str] = []  # IDs des chapitres accessibles
    purchased_chapters: List[str] = []  # IDs des chapitres achetés

class PaymentApprovalData(BaseModel):
    admin_notes: str = ""

class PaymentRejectionData(BaseModel):
    admin_notes: str

class CoursePricingData(BaseModel):
    full_price: float
    chapter_price: float
    is_free: bool = False

class PDFSupport(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    lesson_id: str  # PDF associé à une leçon spécifique
    course_id: str  # Course de la leçon (pour faciliter les requêtes)
    teacher_id: str  # Professeur qui a uploadé le PDF
    original_filename: str  # Nom original du fichier
    display_name: str  # Nom choisi par le professeur
    file_path: str  # Chemin de stockage du fichier
    file_size: int  # Taille du fichier en bytes
    upload_date: datetime = Field(default_factory=datetime.utcnow)
    updated_date: Optional[datetime] = None
    
class PDFUploadData(BaseModel):
    lesson_id: str
    display_name: str

# Final Evaluation System Models
class QCMQuestion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    evaluation_id: str  # ID de l'évaluation QCM
    question_text: str
    question_type: str = "multiple_choice"  # Type de question
    options: List[str]  # Options de réponse (A, B, C, D)
    correct_answer: int  # Index de la bonne réponse (0, 1, 2, 3)
    points: int = 1  # Points attribués à cette question
    order: int  # Ordre d'affichage
    created_at: datetime = Field(default_factory=datetime.utcnow)

class QCMEvaluation(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    course_id: str  # Formation associée
    teacher_id: str  # Professeur créateur
    title: str
    description: str = ""
    time_limit_minutes: int = 90  # Durée en minutes (1h30)
    passing_score: int = 10  # Seuil de validation sur 20
    total_points: int = 20  # Total des points (calculé automatiquement)
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class QCMAttempt(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    evaluation_id: str
    student_id: str
    course_id: str
    started_at: datetime = Field(default_factory=datetime.utcnow)
    submitted_at: Optional[datetime] = None
    time_remaining_seconds: Optional[int] = None
    answers: Dict[str, int] = {}  # question_id -> selected_option_index
    score: Optional[int] = None  # Note sur 20
    is_passed: Optional[bool] = None  # Si l'évaluation est validée
    is_completed: bool = False

class PracticalExercise(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    course_id: str  # Formation associée
    teacher_id: str  # Professeur créateur
    title: str
    description: str = ""
    instructions: str = ""  # Instructions détaillées
    exercise_file_path: str = ""  # Chemin vers l'énoncé (Word/PDF)
    exercise_filename: str = ""  # Nom original du fichier
    due_date: Optional[datetime] = None  # Date limite (optionnelle)
    passing_score: int = 10  # Seuil de validation sur 20
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class ExerciseSubmission(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exercise_id: str
    student_id: str
    course_id: str
    submission_file_path: str  # Chemin vers le fichier soumis (PDF)
    submission_filename: str  # Nom original du fichier
    submitted_at: datetime = Field(default_factory=datetime.utcnow)
    # Correction par le professeur
    corrected_file_path: Optional[str] = None  # Fichier corrigé par le prof
    corrected_filename: Optional[str] = None
    score: Optional[int] = None  # Note sur 20
    feedback: str = ""  # Commentaires du professeur
    is_passed: Optional[bool] = None  # Si l'exercice est validé
    corrected_at: Optional[datetime] = None
    corrected_by: Optional[str] = None  # ID du professeur

class FinalEvaluationStatus(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    student_id: str
    course_id: str
    # Statuts des évaluations
    qcm_completed: bool = False
    qcm_score: Optional[int] = None
    qcm_passed: bool = False
    exercise_submitted: bool = False
    exercise_score: Optional[int] = None
    exercise_passed: bool = False
    # Statut global
    final_average: Optional[float] = None
    course_validated: bool = False
    completed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

# Data models for API requests
class QCMQuestionCreate(BaseModel):
    question_text: str
    options: List[str]
    correct_answer: int
    points: int = 1
    order: int

class QCMEvaluationCreate(BaseModel):
    title: str
    description: str = ""
    questions: List[QCMQuestionCreate]

class QCMAnswerSubmission(BaseModel):
    evaluation_id: str
    answers: Dict[str, int]  # question_id -> selected_option_index

class PracticalExerciseCreate(BaseModel):
    title: str
    description: str = ""
    instructions: str = ""

# Live Interactive System Models

class LiveSessionStatus(str, Enum):
    SCHEDULED = "scheduled"  # Planifiée
    LIVE = "live"  # En cours
    ENDED = "ended"  # Terminée
    CANCELLED = "cancelled"  # Annulée

class LiveParticipantRole(str, Enum):
    HOST = "host"  # Professeur (animateur)
    MODERATOR = "moderator"  # Modérateur
    PARTICIPANT = "participant"  # Étudiant participant
    VIEWER = "viewer"  # Spectateur uniquement

class LiveReactionType(str, Enum):
    LIKE = "like"  # 👍
    LOVE = "love"  # ❤️
    LAUGH = "laugh"  # 😂
    WOW = "wow"  # 😮
    SAD = "sad"  # 😢
    ANGRY = "angry"  # 😠
    APPLAUSE = "applause"  # 👏
    QUESTION = "question"  # ❓

class LivePollType(str, Enum):
    MULTIPLE_CHOICE = "multiple_choice"  # Choix multiples
    YES_NO = "yes_no"  # Oui/Non
    RATING = "rating"  # Note (1-5)
    TEXT = "text"  # Réponse libre

class LiveSession(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    course_id: str  # Cours associé
    teacher_id: str  # Professeur animateur
    title: str
    description: str = ""
    scheduled_start: Optional[datetime] = None  # Heure de début prévue
    scheduled_end: Optional[datetime] = None  # Heure de fin prévue
    actual_start: Optional[datetime] = None  # Heure de début réelle
    actual_end: Optional[datetime] = None  # Heure de fin réelle
    status: LiveSessionStatus = LiveSessionStatus.SCHEDULED
    # Configuration Jitsi
    jitsi_room_name: str = ""  # Nom de la salle Jitsi
    jitsi_room_password: str = ""  # Mot de passe optionnel
    # Paramètres
    max_participants: int = 100  # Limite de participants
    enable_chat: bool = True
    enable_reactions: bool = True
    enable_polls: bool = True
    enable_qa: bool = True
    enable_screen_share: bool = True
    enable_recording: bool = True
    # Notifications
    notification_sent: bool = False  # Notification de début envoyée
    reminder_sent: bool = False  # Rappel 15min avant envoyé
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class LiveParticipant(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    user_id: str
    role: LiveParticipantRole = LiveParticipantRole.PARTICIPANT
    joined_at: Optional[datetime] = None
    left_at: Optional[datetime] = None
    is_online: bool = False
    # Permissions
    can_speak: bool = False  # Micro autorisé
    can_video: bool = False  # Caméra autorisée
    can_screen_share: bool = False  # Partage d'écran autorisé
    is_muted: bool = False  # Rendu muet par l'animateur
    # Statistiques de participation
    total_duration_seconds: int = 0  # Temps total de présence
    message_count: int = 0  # Nombre de messages dans le chat
    reaction_count: int = 0  # Nombre de réactions

class LiveChatMessage(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    user_id: str
    message: str
    message_type: str = "text"  # text, system, emoji
    is_private: bool = False  # Message privé à l'animateur
    replied_to: Optional[str] = None  # ID du message parent si réponse
    created_at: datetime = Field(default_factory=datetime.utcnow)
    is_deleted: bool = False
    deleted_by: Optional[str] = None  # ID de l'utilisateur qui a supprimé

class LiveReaction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    user_id: str
    reaction_type: LiveReactionType
    created_at: datetime = Field(default_factory=datetime.utcnow)

class LivePoll(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    created_by: str  # ID du professeur
    title: str
    description: str = ""
    poll_type: LivePollType
    options: List[str] = []  # Pour choix multiples
    min_rating: int = 1  # Pour rating
    max_rating: int = 5  # Pour rating
    is_active: bool = True
    is_anonymous: bool = True  # Réponses anonymes
    multiple_answers: bool = False  # Plusieurs réponses autorisées
    created_at: datetime = Field(default_factory=datetime.utcnow)
    ended_at: Optional[datetime] = None

class LivePollResponse(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    poll_id: str
    user_id: str
    session_id: str
    selected_options: List[int] = []  # Index des options sélectionnées
    rating_value: Optional[int] = None  # Pour les sondages de notation
    text_response: str = ""  # Pour les réponses libres
    created_at: datetime = Field(default_factory=datetime.utcnow)

class LiveQAQuestion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    user_id: str
    question: str
    is_answered: bool = False
    answer: str = ""
    answered_by: Optional[str] = None  # ID du professeur
    answered_at: Optional[datetime] = None
    upvotes: int = 0  # Votes pour prioriser les questions
    created_at: datetime = Field(default_factory=datetime.utcnow)

class LiveRecording(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    title: str
    file_path: str = ""  # Chemin vers le fichier d'enregistrement
    file_size: int = 0  # Taille en octets
    duration_seconds: int = 0  # Durée en secondes
    thumbnail_path: str = ""  # Miniature de prévisualisation
    is_processed: bool = False  # Traitement terminé
    is_available: bool = False  # Disponible pour replay
    view_count: int = 0  # Nombre de vues
    created_at: datetime = Field(default_factory=datetime.utcnow)
    processed_at: Optional[datetime] = None

class LiveSessionAnalytics(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    peak_participants: int = 0  # Pic de participants simultanés
    total_participants: int = 0  # Total de participants uniques
    average_duration_seconds: int = 0  # Durée moyenne de présence
    total_messages: int = 0  # Total de messages chat
    total_reactions: int = 0  # Total de réactions
    total_polls: int = 0  # Total de sondages créés
    total_qa_questions: int = 0  # Total de questions Q&A
    engagement_score: float = 0.0  # Score d'engagement (0-100)
    created_at: datetime = Field(default_factory=datetime.utcnow)

# Request/Response Models pour les Lives
class LiveSessionCreate(BaseModel):
    course_id: str
    title: str
    description: str = ""
    scheduled_start: Optional[datetime] = None
    scheduled_end: Optional[datetime] = None
    max_participants: int = 100
    enable_chat: bool = True
    enable_reactions: bool = True
    enable_polls: bool = True
    enable_qa: bool = True
    enable_screen_share: bool = True
    enable_recording: bool = True

class LiveSessionUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    scheduled_start: Optional[datetime] = None
    scheduled_end: Optional[datetime] = None
    max_participants: Optional[int] = None
    enable_chat: Optional[bool] = None
    enable_reactions: Optional[bool] = None
    enable_polls: Optional[bool] = None
    enable_qa: Optional[bool] = None
    enable_screen_share: Optional[bool] = None
    enable_recording: Optional[bool] = None

class LiveChatMessageCreate(BaseModel):
    message: str
    is_private: bool = False
    replied_to: Optional[str] = None

class LivePollCreate(BaseModel):
    title: str
    description: str = ""
    poll_type: LivePollType
    options: List[str] = []
    min_rating: int = 1
    max_rating: int = 5
    is_anonymous: bool = True
    multiple_answers: bool = False

class LivePollResponseCreate(BaseModel):
    selected_options: List[int] = []
    rating_value: Optional[int] = None
    text_response: str = ""

class LiveQAQuestionCreate(BaseModel):
    question: str

class LiveQAAnswer(BaseModel):
    answer: str

class LiveParticipantUpdate(BaseModel):
    can_speak: Optional[bool] = None
    can_video: Optional[bool] = None
    can_screen_share: Optional[bool] = None
    is_muted: Optional[bool] = None

# Utility functions
def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return hash_password(plain_password) == hashed_password

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def generate_reset_code():
    """Génère un code de réinitialisation à 6 chiffres"""
    return ''.join(secrets.choice(string.digits) for _ in range(6))

# La fonction send_reset_email est maintenant importée depuis email_service.py

def ensure_user_fields(user_data):
    """Ensure user data has all required fields for backward compatibility"""
    if not user_data:
        return None
    
    # Add default values for new fields if they don't exist
    if 'first_name' not in user_data:
        user_data['first_name'] = ""
    if 'profile_picture' not in user_data:
        user_data['profile_picture'] = ""
    if 'status' not in user_data:
        user_data['status'] = UserStatus.ACTIVE  # Anciens utilisateurs sont actifs par défaut
    if 'updated_at' not in user_data:
        user_data['updated_at'] = user_data.get('created_at', datetime.utcnow())
    
    # Support multi-rôles : convertir l'ancien format vers le nouveau
    if 'roles' not in user_data and 'role' in user_data:
        user_data['roles'] = [user_data['role']]
    elif 'roles' not in user_data:
        user_data['roles'] = [UserRole.STUDENT]  # Par défaut
    
    # Maintenir la rétrocompatibilité : définir le rôle principal
    if 'role' not in user_data and user_data.get('roles'):
        user_data['role'] = user_data['roles'][0]  # Premier rôle comme principal
    
    return user_data

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    if not credentials:
        raise HTTPException(status_code=401, detail="Informations d'authentification requises")
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Informations d'authentification non valides")
        user = await db.users.find_one({"id": user_id})
        if user is None:
            raise HTTPException(status_code=401, detail="Utilisateur non trouvé")
        
        # Ensure backward compatibility
        user = ensure_user_fields(user)
        return UserResponse(**user)
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Informations d'authentification non valides")

async def get_current_user_optional(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    if not credentials:
        return None
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            return None
        user = await db.users.find_one({"id": user_id})
        if user is None:
            return None
        
        # Ensure backward compatibility
        user = ensure_user_fields(user)
        return UserResponse(**user)
    except jwt.InvalidTokenError:
        return None

# Freemium utility functions
async def get_student_course_access(student_id: str, course_id: str) -> CourseAccess:
    """Récupère l'accès d'un étudiant à un cours (chapitres gratuits + achetés)"""
    
    # Vérifier si l'étudiant a acheté la formation complète
    full_course_purchase = await db.purchases.find_one({
        "student_id": student_id,
        "course_id": course_id,
        "purchase_type": PurchaseType.FULL_COURSE,
        "status": PaymentStatus.APPROVED
    })
    
    if full_course_purchase:
        # Accès complet à la formation
        chapters = await db.chapters.find({"course_id": course_id}).to_list(1000)
        chapter_ids = [ch["id"] for ch in chapters]
        return CourseAccess(
            course_id=course_id,
            student_id=student_id,
            has_full_access=True,
            accessible_chapters=chapter_ids,
            purchased_chapters=chapter_ids
        )
    
    # Vérifier les achats de chapitres individuels
    chapter_purchases = await db.purchases.find({
        "student_id": student_id,
        "course_id": course_id,
        "purchase_type": PurchaseType.CHAPTER,
        "status": PaymentStatus.APPROVED
    }).to_list(1000)
    
    purchased_chapter_ids = [p["chapter_id"] for p in chapter_purchases if p.get("chapter_id")]
    
    # Récupérer tous les chapitres du cours triés par ordre
    chapters = await db.chapters.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    
    # Le premier chapitre est toujours gratuit
    accessible_chapters = []
    if chapters:
        first_chapter = chapters[0]
        accessible_chapters.append(first_chapter["id"])
        
        # Ajouter les chapitres explicitement marqués comme gratuits
        for chapter in chapters:
            if chapter.get("is_free", False):
                accessible_chapters.append(chapter["id"])
    
    # Ajouter les chapitres achetés
    accessible_chapters.extend(purchased_chapter_ids)
    
    # Supprimer les doublons
    accessible_chapters = list(set(accessible_chapters))
    
    return CourseAccess(
        course_id=course_id,
        student_id=student_id,
        has_full_access=False,
        accessible_chapters=accessible_chapters,
        purchased_chapters=purchased_chapter_ids
    )

async def calculate_course_pricing(course_id: str):
    """Calcule les prix d'un cours (chapitres individuels vs formation complète)"""
    course = await db.courses.find_one({"id": course_id})
    if not course:
        return None
    
    chapters = await db.chapters.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    
    # Si la formation est entièrement gratuite
    if course.get("is_free", False):
        return {
            "course_id": course_id,
            "is_free": True,
            "full_price": 0.0,
            "chapter_price": 0.0,
            "total_chapters": len(chapters),
            "free_chapters": len(chapters)
        }
    
    # Calculer le nombre de chapitres payants
    free_chapters_count = sum(1 for ch in chapters if ch.get("is_free", False) or ch.get("order", 1) == 1)
    paid_chapters_count = len(chapters) - free_chapters_count
    
    return {
        "course_id": course_id,
        "is_free": False,
        "full_price": course.get("full_price", 75.0),
        "chapter_price": course.get("chapter_price", 15.0),
        "total_chapters": len(chapters),
        "free_chapters": free_chapters_count,
        "paid_chapters": paid_chapters_count,
        "estimated_total": paid_chapters_count * course.get("chapter_price", 15.0)
    }

# Authentication endpoints
@api_router.post("/register", response_model=UserResponse)
async def register(user_data: UserCreate):
    # Check if user already exists
    existing_user = await db.users.find_one({"email": user_data.email})
    if existing_user:
        # Utilisateur existe : vérifier s'il a déjà ce rôle
        ensure_user_fields(existing_user)
        existing_roles = existing_user.get('roles', [])
        
        if user_data.role in existing_roles:
            raise HTTPException(
                status_code=400, 
                detail=f"Vous avez déjà un compte avec le rôle {user_data.role}. Utilisez la connexion."
            )
        else:
            # Propose d'ajouter le nouveau rôle
            raise HTTPException(
                status_code=409,  # Conflict status pour indiquer qu'un traitement spécial est nécessaire
                detail={
                    "message": "Un compte existe déjà avec cet email",
                    "existing_roles": existing_roles,
                    "suggested_action": "add_role",
                    "new_role": user_data.role
                }
            )
    
    # Create new user with multi-role support
    user_dict = user_data.dict()
    user_dict["password"] = hash_password(user_data.password)
    user_dict["roles"] = [user_data.role]  # Nouveau système multi-rôles
    
    # Ensure all required fields are present
    if "first_name" not in user_dict:
        user_dict["first_name"] = ""
    if "profile_picture" not in user_dict:
        user_dict["profile_picture"] = ""
    if "updated_at" not in user_dict:
        user_dict["updated_at"] = datetime.utcnow()
    
    # Set status based on role
    if user_data.role == UserRole.TEACHER:
        user_dict["status"] = UserStatus.PENDING  # Professeurs en attente de validation
    else:
        user_dict["status"] = UserStatus.ACTIVE   # Étudiants et admins actifs immédiatement
    
    user = User(**user_dict)
    
    await db.users.insert_one(user.dict())
    
    # Envoyer l'email approprié selon le rôle
    try:
        if user_data.role == UserRole.TEACHER:
            # Email d'attente de validation pour les professeurs
            send_teacher_pending_email(user.email, user.name)
            logger.info(f"Teacher pending validation email sent to {user.email}")
        else:
            # Email de bienvenue pour les étudiants et admins
            send_welcome_email(user.email, user.name)
            logger.info(f"Welcome email sent to {user.email}")
    except Exception as e:
        logger.warning(f"Failed to send email to {user.email}: {str(e)}")
        # On ne fait pas échouer l'inscription si l'email ne peut pas être envoyé
    
    return UserResponse(**user.dict())

@api_router.post("/add-role", response_model=UserResponse)
async def add_role(request: AddRoleRequest):
    """Ajouter un nouveau rôle à un utilisateur existant"""
    # Vérifier que l'utilisateur existe et que le mot de passe est correct
    existing_user = await db.users.find_one({"email": request.email})
    if not existing_user:
        raise HTTPException(status_code=404, detail="Utilisateur non trouvé")
    
    if not verify_password(request.password, existing_user["password"]):
        raise HTTPException(status_code=401, detail="Mot de passe incorrect")
    
    # Préparer les données utilisateur avec tous les champs requis
    ensure_user_fields(existing_user)
    existing_roles = existing_user.get('roles', [])
    
    # Vérifier que l'utilisateur n'a pas déjà ce rôle
    if request.role in existing_roles:
        raise HTTPException(
            status_code=400, 
            detail=f"Vous avez déjà le rôle {request.role}"
        )
    
    # Ajouter le nouveau rôle
    new_roles = existing_roles + [request.role]
    
    # Déterminer le nouveau statut selon le rôle ajouté
    new_status = existing_user.get('status', UserStatus.ACTIVE)
    if request.role == UserRole.TEACHER and new_status != UserStatus.PENDING:
        # Si on ajoute le rôle professeur et que l'utilisateur n'est pas déjà en attente
        new_status = UserStatus.PENDING
    
    # Mettre à jour l'utilisateur
    update_data = {
        "roles": new_roles,
        "role": new_roles[0],  # Le premier rôle reste le principal
        "status": new_status,
        "updated_at": datetime.utcnow()
    }
    
    await db.users.update_one(
        {"email": request.email},
        {"$set": update_data}
    )
    
    # Récupérer l'utilisateur mis à jour
    updated_user = await db.users.find_one({"email": request.email})
    ensure_user_fields(updated_user)
    
    # Envoyer l'email approprié selon le nouveau rôle
    try:
        if request.role == UserRole.TEACHER:
            send_teacher_pending_email(updated_user["email"], updated_user["name"])
            logger.info(f"Teacher pending validation email sent for new role to {updated_user['email']}")
        else:
            send_welcome_email(updated_user["email"], updated_user["name"])
            logger.info(f"Welcome email sent for new role to {updated_user['email']}")
    except Exception as e:
        logger.warning(f"Failed to send email for new role to {updated_user['email']}: {str(e)}")
    
    return UserResponse(**updated_user)

@api_router.post("/login")
async def login(user_data: UserLogin):
    user = await db.users.find_one({"email": user_data.email})
    if not user or not verify_password(user_data.password, user["password"]):
        raise HTTPException(status_code=401, detail="Informations d'identification non valides")
    
    # Ensure backward compatibility
    user = ensure_user_fields(user)
    
    # Vérifier le statut du compte
    if user["status"] == UserStatus.PENDING:
        raise HTTPException(
            status_code=403, 
            detail="Votre compte est en attente de validation par un administrateur. Vous recevrez un email de confirmation une fois votre compte validé."
        )
    elif user["status"] == UserStatus.REJECTED:
        raise HTTPException(
            status_code=403, 
            detail="Votre demande d'inscription a été refusée. Contactez l'administration pour plus d'informations."
        )
    
    access_token = create_access_token(data={"sub": user["id"]})
    return {"access_token": access_token, "token_type": "bearer", "user": UserResponse(**user)}

@api_router.get("/me", response_model=UserResponse)
async def get_current_user_info(current_user: UserResponse = Depends(get_current_user)):
    return current_user

# Password Reset endpoints
@api_router.post("/auth/forgot-password")
async def forgot_password(request: ForgotPasswordRequest):
    try:
        # Vérifier si l'utilisateur existe
        user = await db.users.find_one({"email": request.email})
        if not user:
            raise HTTPException(status_code=404, detail="Aucun compte trouvé avec cette adresse email")
        
        # Générer un code de réinitialisation
        reset_code = generate_reset_code()
        
        # Supprimer les anciens tokens pour cet email
        await db.password_reset_tokens.delete_many({"email": request.email})
        
        # Créer un nouveau token de réinitialisation
        reset_token = PasswordResetToken(
            email=request.email,
            reset_code=reset_code
        )
        
        await db.password_reset_tokens.insert_one(reset_token.dict())
        
        # Envoyer l'email de réinitialisation via SendGrid
        try:
            send_reset_email(request.email, reset_code)
            logger.info(f"Password reset email sent successfully to {request.email}")
        except EmailDeliveryError as e:
            logger.error(f"Failed to send reset email to {request.email}: {str(e)}")
            # Supprimer le token si l'email n'a pas pu être envoyé
            await db.password_reset_tokens.delete_many({"email": request.email, "reset_code": reset_code})
            raise HTTPException(status_code=500, detail="Impossible d'envoyer l'email de réinitialisation. Veuillez réessayer.")
        
        return {"message": "Un code de réinitialisation a été envoyé à votre email"}
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error in forgot_password: {str(e)}")
        raise HTTPException(status_code=500, detail="Une erreur inattendue s'est produite")

@api_router.post("/auth/reset-password")
async def reset_password(request: ResetPasswordRequest):
    # Vérifier le token de réinitialisation
    reset_token = await db.password_reset_tokens.find_one({
        "email": request.email,
        "reset_code": request.reset_code,
        "used": False
    })
    
    if not reset_token:
        raise HTTPException(status_code=400, detail="Code de réinitialisation invalide ou expiré")
    
    # Vérifier si le token n'a pas expiré
    if datetime.utcnow() > reset_token["expires_at"]:
        raise HTTPException(status_code=400, detail="Le code de réinitialisation a expiré")
    
    # Vérifier si l'utilisateur existe
    user = await db.users.find_one({"email": request.email})
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    
    # Hacher le nouveau mot de passe
    new_password_hash = hash_password(request.new_password)
    
    # Mettre à jour le mot de passe de l'utilisateur
    await db.users.update_one(
        {"email": request.email},
        {"$set": {"password": new_password_hash}}
    )
    
    # Marquer le token comme utilisé
    await db.password_reset_tokens.update_one(
        {"id": reset_token["id"]},
        {"$set": {"used": True}}
    )
    
    return {"message": "Mot de passe réinitialisé avec succès"}

# Course endpoints
@api_router.post("/courses", response_model=Course)
async def create_course(course_data: CourseCreate, current_user: UserResponse = Depends(get_current_user)):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create courses")
    
    course_dict = course_data.dict()
    course_dict["teacher_id"] = current_user.id
    course = Course(**course_dict)
    
    await db.courses.insert_one(course.dict())
    return course

@api_router.put("/courses/{course_id}", response_model=Course)
async def update_course(course_id: str, course_data: CourseCreate, current_user: UserResponse = Depends(get_current_user)):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can update courses")
    
    # Check if course exists and belongs to teacher
    existing_course = await db.courses.find_one({"id": course_id, "teacher_id": current_user.id})
    if not existing_course:
        raise HTTPException(status_code=404, detail="Course not found or not authorized")
    
    # Update course
    update_data = course_data.dict()
    update_data["updated_at"] = datetime.utcnow()
    
    await db.courses.update_one(
        {"id": course_id, "teacher_id": current_user.id},
        {"$set": update_data}
    )
    
    # Return updated course
    updated_course = await db.courses.find_one({"id": course_id})
    return Course(**updated_course)

@api_router.get("/courses", response_model=List[Course])
async def get_courses(current_user: UserResponse = Depends(get_current_user)):
    if current_user.role == UserRole.TEACHER:
        courses = await db.courses.find({"teacher_id": current_user.id}).to_list(1000)
    else:
        # For students, get enrolled courses
        enrollments = await db.enrollments.find({"student_id": current_user.id}).to_list(1000)
        course_ids = [enrollment["course_id"] for enrollment in enrollments]
        courses = await db.courses.find({"id": {"$in": course_ids}}).to_list(1000)
    
    # Clean courses to remove MongoDB ObjectIds
    cleaned_courses = []
    for course in courses:
        if "_id" in course:
            del course["_id"]
        cleaned_courses.append(Course(**course))
    
    return cleaned_courses

@api_router.get("/courses/available")
async def get_available_courses(current_user: UserResponse = Depends(get_current_user)):
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can view available courses")
    
    # Récupérer tous les cours créés par des professeurs
    courses = await db.courses.find({"teacher_id": {"$exists": True, "$ne": None}}).to_list(1000)
    
    # Enrichir chaque cours avec les informations du professeur
    enriched_courses = []
    for course in courses:
        if "_id" in course:
            del course["_id"]
        
        # Récupérer les informations du professeur
        teacher = await db.users.find_one({"id": course["teacher_id"]})
        if teacher:
            # Préparer les données pour la rétrocompatibilité
            ensure_user_fields(teacher)
            
            # Ajouter les informations du professeur au cours
            course["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
            course["teacher_email"] = teacher.get('email', '')
        else:
            course["teacher_name"] = "Professeur"
            course["teacher_email"] = ""
        
        enriched_courses.append(course)
    
    return enriched_courses

@api_router.post("/courses/{course_id}/enroll")
async def enroll_in_course(course_id: str, current_user: UserResponse = Depends(get_current_user)):
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can enroll in courses")
    
    # Check if course exists
    course = await db.courses.find_one({"id": course_id})
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    
    # Check if already enrolled
    existing_enrollment = await db.enrollments.find_one({"student_id": current_user.id, "course_id": course_id})
    if existing_enrollment:
        raise HTTPException(status_code=400, detail="Already enrolled in this course")
    
    enrollment = Enrollment(student_id=current_user.id, course_id=course_id)
    await db.enrollments.insert_one(enrollment.dict())
    return {"message": "Successfully enrolled in course"}

async def save_video_file(video: UploadFile) -> tuple[str, int]:
    """Sauvegarde un fichier vidéo et retourne le nom du fichier et sa taille"""
    # Générer un nom de fichier unique
    file_extension = video.filename.split('.')[-1] if '.' in video.filename else 'mp4'
    filename = f"{uuid.uuid4()}.{file_extension}"
    file_path = UPLOAD_DIR / filename
    
    # Sauvegarder le fichier par chunks pour économiser la mémoire
    file_size = 0
    async with aiofiles.open(file_path, 'wb') as f:
        while chunk := await video.read(8192):  # Lire par chunks de 8KB
            await f.write(chunk)
            file_size += len(chunk)
    
    return filename, file_size

def delete_video_file(filename: str):
    """Supprime un fichier vidéo du disque"""
    try:
        file_path = UPLOAD_DIR / filename
        if file_path.exists():
            file_path.unlink()
    except Exception as e:
        logger.warning(f"Failed to delete video file {filename}: {e}")

# Chapter endpoints
@api_router.post("/courses/{course_id}/chapters")
async def create_chapter(
    course_id: str, 
    chapter_data: ChapterCreate, 
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create chapters")
    
    # Check if course exists and belongs to teacher
    course = await db.courses.find_one({"id": course_id, "teacher_id": current_user.id})
    if not course:
        raise HTTPException(status_code=404, detail="Course not found or not authorized")
    
    # Déterminer si c'est le premier chapitre (automatiquement gratuit)
    existing_chapters_count = await db.chapters.count_documents({"course_id": course_id})
    is_first_chapter = existing_chapters_count == 0
    
    chapter = Chapter(
        course_id=course_id,
        title=chapter_data.title,
        description=chapter_data.description,
        order=chapter_data.order,
        is_free=is_first_chapter,  # Premier chapitre automatiquement gratuit
        price=course.get("chapter_price", 15.0)  # Utiliser le prix par défaut du cours
    )
    
    await db.chapters.insert_one(chapter.dict())
    return chapter

@api_router.get("/courses/{course_id}/chapters")
async def get_chapters(
    course_id: str, 
    current_user: UserResponse = Depends(get_current_user)
):
    # Vérifier l'accès au cours
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.STUDENT:
        # Étudiant doit être inscrit au cours
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": course_id
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        course = await db.courses.find_one({
            "id": course_id, 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    # Récupérer tous les chapitres du cours, triés par ordre
    chapters = await db.chapters.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    
    # Pour les étudiants, ajouter les informations d'accès
    student_access = None
    if current_user.role == UserRole.STUDENT:
        student_access = await get_student_course_access(current_user.id, course_id)
    
    # Nettoyer les données et ajouter les informations d'accès
    cleaned_chapters = []
    for chapter in chapters:
        if "_id" in chapter:
            del chapter["_id"]
        
        # Pour les étudiants, ajouter l'information d'accès au chapitre
        if current_user.role == UserRole.STUDENT and student_access:
            chapter["is_accessible"] = chapter["id"] in student_access.accessible_chapters
            chapter["is_purchased"] = chapter["id"] in student_access.purchased_chapters
        else:
            # Admin et professeurs ont accès à tout
            chapter["is_accessible"] = True
            chapter["is_purchased"] = True
        
        cleaned_chapters.append(chapter)
    
    return cleaned_chapters

@api_router.put("/chapters/{chapter_id}")
async def update_chapter(
    chapter_id: str,
    chapter_data: ChapterCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can update chapters")
    
    # Vérifier que le chapitre existe et appartient au professeur
    chapter = await db.chapters.find_one({"id": chapter_id})
    if not chapter:
        raise HTTPException(status_code=404, detail="Chapter not found")
    
    course = await db.courses.find_one({
        "id": chapter["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized to update this chapter")
    
    # Mettre à jour le chapitre
    update_data = {
        "title": chapter_data.title,
        "description": chapter_data.description,
        "order": chapter_data.order,
        "updated_at": datetime.utcnow()
    }
    
    await db.chapters.update_one(
        {"id": chapter_id},
        {"$set": update_data}
    )
    
    # Retourner le chapitre mis à jour
    updated_chapter = await db.chapters.find_one({"id": chapter_id})
    if "_id" in updated_chapter:
        del updated_chapter["_id"]
    
    return updated_chapter

@api_router.delete("/chapters/{chapter_id}")
async def delete_chapter(
    chapter_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can delete chapters")
    
    # Vérifier que le chapitre existe et appartient au professeur
    chapter = await db.chapters.find_one({"id": chapter_id})
    if not chapter:
        raise HTTPException(status_code=404, detail="Chapter not found")
    
    course = await db.courses.find_one({
        "id": chapter["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized to delete this chapter")
    
    # Supprimer tous les cours/leçons de ce chapitre
    lessons = await db.lessons.find({"chapter_id": chapter_id}).to_list(1000)
    for lesson in lessons:
        # Supprimer les fichiers vidéo associés
        if lesson.get("video_filename"):
            await delete_video_file(lesson["video_filename"])
        
        # Supprimer les commentaires
        await db.comments.delete_many({"lesson_id": lesson["id"]})
        
        # Supprimer les quiz
        await db.quizzes.delete_many({"lesson_id": lesson["id"]})
        
        # Supprimer les tentatives de quiz
        await db.quiz_attempts.delete_many({"lesson_id": lesson["id"]})
        
        # Supprimer la progression
        await db.progress.delete_many({"lesson_id": lesson["id"]})
    
    # Supprimer tous les cours du chapitre
    await db.lessons.delete_many({"chapter_id": chapter_id})
    
    # Supprimer le chapitre
    await db.chapters.delete_one({"id": chapter_id})
    
    return {"message": "Chapter and all its content deleted successfully"}

# Lesson endpoints
@api_router.post("/chapters/{chapter_id}/lessons")
async def create_lesson(
    chapter_id: str, 
    title: str = Form(...),
    description: str = Form(...),
    order: int = Form(...),
    video: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create lessons")
    
    # Check if chapter exists and belongs to teacher
    chapter = await db.chapters.find_one({"id": chapter_id})
    if not chapter:
        raise HTTPException(status_code=404, detail="Chapter not found")
    
    course = await db.courses.find_one({
        "id": chapter["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized to add lessons to this chapter")
    
    # Valider le type de fichier
    if not video.content_type or not video.content_type.startswith('video/'):
        raise HTTPException(status_code=400, detail="File must be a video")
    
    try:
        # Sauvegarder le fichier vidéo
        filename, file_size = await save_video_file(video)
        
        lesson = Lesson(
            chapter_id=chapter_id,
            course_id=chapter["course_id"],  # Pour référence rapide
            title=title,
            description=description,
            video_filename=filename,
            video_size=file_size,
            video_type=video.content_type,
            order=order
        )
        
        await db.lessons.insert_one(lesson.dict())
        return lesson
        
    except Exception as e:
        logger.error(f"Failed to create lesson: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to create lesson: {str(e)}")

@api_router.put("/lessons/{lesson_id}")
async def update_lesson(
    lesson_id: str,
    title: str = Form(...),
    description: str = Form(...),
    order: int = Form(...),
    video: UploadFile = File(None),
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can update lessons")
    
    # Check if lesson exists
    existing_lesson = await db.lessons.find_one({"id": lesson_id})
    if not existing_lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check if teacher owns the course
    course = await db.courses.find_one({
        "id": existing_lesson["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    # Prepare update data
    update_data = {
        "title": title,
        "description": description,
        "order": order,
        "updated_at": datetime.utcnow()
    }
    
    # If new video is provided, save it and delete the old one
    if video:
        if not video.content_type or not video.content_type.startswith('video/'):
            raise HTTPException(status_code=400, detail="File must be a video")
        
        try:
            # Sauvegarder le nouveau fichier vidéo
            filename, file_size = await save_video_file(video)
            
            # Supprimer l'ancien fichier vidéo
            if existing_lesson.get("video_filename"):
                delete_video_file(existing_lesson["video_filename"])
            
            update_data["video_filename"] = filename
            update_data["video_type"] = video.content_type
            update_data["video_size"] = file_size
        except Exception as e:
            logger.error(f"Failed to update video: {e}")
            raise HTTPException(status_code=500, detail="Failed to upload video")
    
    # Update the lesson
    await db.lessons.update_one(
        {"id": lesson_id},
        {"$set": update_data}
    )
    
    # Return updated lesson
    updated_lesson = await db.lessons.find_one({"id": lesson_id})
    if "_id" in updated_lesson:
        del updated_lesson["_id"]
    
    return Lesson(**updated_lesson)

@api_router.options("/lessons/{lesson_id}/video")
async def options_lesson_video(lesson_id: str):
    """Handle CORS preflight requests for video endpoint"""
    return Response(
        content="",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Max-Age": "86400"
        }
    )

@api_router.get("/lessons/{lesson_id}/video")
async def get_lesson_video(
    lesson_id: str, 
    token: Optional[str] = None,
    current_user: UserResponse = Depends(get_current_user_optional)
):
    # Si le token est passé en paramètre d'URL, l'utiliser pour l'authentification
    if token and not current_user:
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            user_id = payload.get("sub")
            if not user_id:
                raise HTTPException(status_code=401, detail="Invalid token")
            
            user_data = await db.users.find_one({"id": user_id})
            if not user_data:
                raise HTTPException(status_code=401, detail="Utilisateur non trouvé")
            
            # Ensure user has required fields for UserResponse
            ensure_user_fields(user_data)
            current_user = UserResponse(**user_data)
            logger.info(f"Token auth successful for user {current_user.id}")
        except jwt.InvalidTokenError:
            raise HTTPException(status_code=401, detail="Invalid token")
    
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")
    
    logger.info(f"Video access request for lesson {lesson_id} by user {current_user.id} ({current_user.role})")
    
    # Vérifier que la leçon existe
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        logger.warning(f"Lesson {lesson_id} not found")
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    logger.info(f"Lesson found: {lesson.get('title', 'Unknown')} in course {lesson['course_id']}")
    
    # Vérifier les permissions d'accès avec logs détaillés
    if current_user.role == UserRole.ADMIN:
        # Admin has access to all videos for moderation purposes
        logger.info(f"Admin {current_user.id} authorized to access all videos")
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({"id": lesson["course_id"], "teacher_id": current_user.id})
        if not course:
            logger.warning(f"Teacher {current_user.id} not authorized for course {lesson['course_id']}")
            raise HTTPException(status_code=403, detail="Not authorized for this course")
        logger.info(f"Teacher {current_user.id} authorized to access video")
    else:
        enrollment = await db.enrollments.find_one({"student_id": current_user.id, "course_id": lesson["course_id"]})
        if not enrollment:
            logger.warning(f"Student {current_user.id} not enrolled in course {lesson['course_id']}")
            # Essayons de vérifier s'il s'agit d'un cours avec cours disponibles
            course = await db.courses.find_one({"id": lesson["course_id"]})
            if not course:
                logger.error(f"Course {lesson['course_id']} does not exist")
                raise HTTPException(status_code=404, detail="Course not found")
            
            logger.info(f"Course exists: {course.get('title', 'Unknown')} by teacher {course.get('teacher_id', 'Unknown')}")
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        # Vérifier l'accès freemium au chapitre contenant cette leçon
        chapter_id = lesson.get("chapter_id")
        if chapter_id:
            access = await get_student_course_access(current_user.id, lesson["course_id"])
            if chapter_id not in access.accessible_chapters:
                logger.warning(f"Student {current_user.id} does not have access to chapter {chapter_id}")
                raise HTTPException(status_code=402, detail="Chapter not accessible - payment required")
        
        logger.info(f"Student {current_user.id} is enrolled and authorized to access video")
    
    # Gérer les deux formats : nouveau (fichier) et ancien (base64)
    if lesson.get("video_filename"):
        # Nouveau système : servir le fichier depuis le disque avec CORS headers
        video_path = UPLOAD_DIR / lesson["video_filename"]
        if not video_path.exists():
            logger.error(f"Video file not found: {video_path}")
            raise HTTPException(status_code=404, detail="Video file not found")
        
        logger.info(f"Serving video file: {lesson['video_filename']}")
        
        # FileResponse avec headers CORS personnalisés
        response = FileResponse(
            path=video_path, 
            media_type=lesson["video_type"], 
            filename=lesson["video_filename"]
        )
        
        # Ajouter les en-têtes CORS nécessaires pour les vidéos
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Methods"] = "GET, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response.headers["Access-Control-Expose-Headers"] = "Content-Length, Content-Range"
        response.headers["Accept-Ranges"] = "bytes"
        
        return response
        
    elif lesson.get("video_data"):
        # Ancien système : retourner les données base64 avec CORS headers
        from fastapi.responses import Response
        import base64
        
        try:
            video_bytes = base64.b64decode(lesson["video_data"])
            logger.info(f"Serving base64 video data ({len(video_bytes)} bytes)")
            
            response = Response(
                content=video_bytes,
                media_type=lesson["video_type"],
                headers={
                    "Content-Disposition": f"inline; filename=video.{lesson['video_type'].split('/')[-1]}",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, OPTIONS",
                    "Access-Control-Allow-Headers": "Authorization, Content-Type",
                    "Access-Control-Expose-Headers": "Content-Length, Content-Range",
                    "Accept-Ranges": "bytes"
                }
            )
            
            return response
            
        except Exception as e:
            logger.error(f"Failed to decode base64 video: {e}")
            raise HTTPException(status_code=500, detail="Video data corrupted")
    else:
        logger.warning(f"No video data found for lesson {lesson_id}")
        raise HTTPException(status_code=404, detail="No video data found")

@api_router.get("/chapters/{chapter_id}/lessons")
async def get_chapter_lessons(chapter_id: str, current_user: UserResponse = Depends(get_current_user)):
    # Vérifier que le chapitre existe
    chapter = await db.chapters.find_one({"id": chapter_id})
    if not chapter:
        raise HTTPException(status_code=404, detail="Chapter not found")
    
    # Vérifier l'accès au cours contenant ce chapitre
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": chapter["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    else:
        # Étudiant - vérifier inscription ET accès freemium
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": chapter["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        # Vérifier l'accès freemium au chapitre
        access = await get_student_course_access(current_user.id, chapter["course_id"])
        if chapter_id not in access.accessible_chapters:
            raise HTTPException(status_code=402, detail="Chapter not accessible - payment required")
    
    # Récupérer les leçons du chapitre
    lessons = await db.lessons.find({"chapter_id": chapter_id}).sort("order", 1).to_list(1000)
    
    # Nettoyer et assurer la compatibilité
    cleaned_lessons = []
    for lesson in lessons:
        if "_id" in lesson:
            del lesson["_id"]
        
        # Assurer la compatibilité pour les leçons sans video_filename
        if "video_filename" not in lesson:
            lesson["video_filename"] = None
        if "video_size" not in lesson:
            lesson["video_size"] = 0
        if "chapter_id" not in lesson:
            lesson["chapter_id"] = chapter_id
        
        cleaned_lessons.append(lesson)
    
    return cleaned_lessons

@api_router.get("/courses/{course_id}/lessons", response_model=List[Lesson])
async def get_lessons(course_id: str, current_user: UserResponse = Depends(get_current_user)):
    # Check if user has access to course
    if current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({"id": course_id, "teacher_id": current_user.id})
        if not course:
            raise HTTPException(status_code=404, detail="Course not found or not authorized")
    else:
        enrollment = await db.enrollments.find_one({"student_id": current_user.id, "course_id": course_id})
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    lessons = await db.lessons.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    
    # Clean lessons to remove MongoDB ObjectIds and ensure backward compatibility
    cleaned_lessons = []
    for lesson in lessons:
        if "_id" in lesson:
            del lesson["_id"]
        
        # Ensure backward compatibility for lessons without video_filename field
        if "video_filename" not in lesson:
            lesson["video_filename"] = None
        if "video_size" not in lesson:
            lesson["video_size"] = 0
            
        cleaned_lessons.append(Lesson(**lesson))
    
    return cleaned_lessons

@api_router.delete("/lessons/{lesson_id}")
async def delete_lesson(lesson_id: str, current_user: UserResponse = Depends(get_current_user)):
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can delete lessons")
    
    # Check if lesson exists
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check authorization: admin can delete any lesson, teacher can only delete their own
    if current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    # Admin can delete any lesson without additional checks
    
    # Supprimer le fichier vidéo
    if lesson.get("video_filename"):
        delete_video_file(lesson["video_filename"])
    
    # Supprimer la leçon de la base de données
    await db.lessons.delete_one({"id": lesson_id})
    
    # Supprimer les données associées (progress, comments, quizzes, etc.)
    await db.progress.delete_many({"lesson_id": lesson_id})
    await db.comments.delete_many({"lesson_id": lesson_id})
    await db.quizzes.delete_many({"lesson_id": lesson_id})
    await db.quiz_attempts.delete_many({"lesson_id": lesson_id})
    
    return {"message": "Lesson deleted successfully"}

# Progress endpoints
@api_router.post("/lessons/{lesson_id}/progress")
async def update_progress(
    lesson_id: str,
    watch_time: int = Form(...),
    total_duration: int = Form(0),
    watched: bool = Form(False),
    current_user: UserResponse = Depends(get_current_user)
):
    # Validate lesson exists and get lesson details
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Validate that lesson belongs to a course the user is enrolled in
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id, 
        "course_id": lesson["course_id"]
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Validate required fields are not null
    if not lesson.get("chapter_id"):
        raise HTTPException(status_code=400, detail="Lesson has invalid chapter_id")
    
    if not lesson.get("course_id"):
        raise HTTPException(status_code=400, detail="Lesson has invalid course_id")
    
    # Check if progress already exists
    existing_progress = await db.progress.find_one({
        "student_id": current_user.id,
        "lesson_id": lesson_id
    })
    
    # Calculate watch percentage
    watch_percentage = (watch_time / total_duration * 100) if total_duration > 0 else 0
    
    progress_data = {
        "watch_time": watch_time,
        "total_duration": total_duration,
        "watch_percentage": watch_percentage,
        "watched": watched,
        "updated_at": datetime.utcnow()
    }
    
    if existing_progress:
        # Update existing progress
        await db.progress.update_one(
            {"student_id": current_user.id, "lesson_id": lesson_id},
            {"$set": progress_data}
        )
    else:
        # Create new progress record with full validation
        progress = Progress(
            student_id=current_user.id,
            lesson_id=lesson_id,
            chapter_id=lesson["chapter_id"],  # Add missing chapter_id field
            course_id=lesson["course_id"],
            watch_time=watch_time,
            total_duration=total_duration,
            watch_percentage=watch_percentage,
            watched=watched
        )
        await db.progress.insert_one(progress.dict())
    
    return {"message": "Progress updated successfully"}

async def update_course_completion(student_id: str, course_id: str):
    """Update course completion statistics"""
    # Get all lessons for this course
    lessons = await db.lessons.find({"course_id": course_id}).to_list(1000)
    total_lessons = len(lessons)
    
    if total_lessons == 0:
        return
    
    # Get student progress for all lessons in this course
    progress_list = await db.progress.find({
        "student_id": student_id, 
        "course_id": course_id
    }).to_list(1000)
    
    completed_lessons = sum(1 for p in progress_list if p.get("watched", False))
    total_watch_time = sum(p.get("watch_time", 0) for p in progress_list)
    completion_percentage = (completed_lessons / total_lessons) * 100
    
    # Update or create course completion record
    existing_completion = await db.course_completions.find_one({
        "student_id": student_id, 
        "course_id": course_id
    })
    
    completion_data = {
        "total_lessons": total_lessons,
        "completed_lessons": completed_lessons,
        "completion_percentage": completion_percentage,
        "total_watch_time": total_watch_time,
        "updated_at": datetime.utcnow(),
        "completed_at": datetime.utcnow() if completion_percentage == 100 else None
    }
    
    if existing_completion:
        await db.course_completions.update_one(
            {"student_id": student_id, "course_id": course_id},
            {"$set": completion_data}
        )
    else:
        course_completion = CourseCompletion(
            student_id=student_id,
            course_id=course_id,
            **completion_data
        )
        await db.course_completions.insert_one(course_completion.dict())

@api_router.get("/courses/{course_id}/progress")
async def get_course_progress(course_id: str, current_user: UserResponse = Depends(get_current_user)):
    if current_user.role == UserRole.TEACHER:
        # Get all student progress for this course
        course = await db.courses.find_one({"id": course_id, "teacher_id": current_user.id})
        if not course:
            raise HTTPException(status_code=404, detail="Course not found or not authorized")
        
        progress_list = await db.progress.find({"course_id": course_id}).to_list(1000)
        
        # Enrichir chaque progression avec le nom de l'étudiant
        enriched_progress = []
        for prog in progress_list:
            if "_id" in prog:
                del prog["_id"]  # Remove MongoDB ObjectId
            
            # Récupérer les informations de l'étudiant
            student = await db.users.find_one({"id": prog.get("student_id")})
            if student:
                # Préparer les données pour la rétrocompatibilité
                ensure_user_fields(student)
                
                # Ajouter les informations de l'étudiant à la progression
                prog["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
                prog["student_email"] = student.get('email', '')
            else:
                prog["student_name"] = "Étudiant"
                prog["student_email"] = ""
            
            enriched_progress.append(prog)
        
        return enriched_progress
    else:
        # Get student's own progress
        enrollment = await db.enrollments.find_one({"student_id": current_user.id, "course_id": course_id})
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        progress_list = await db.progress.find({"student_id": current_user.id, "course_id": course_id}).to_list(1000)
        # Clean the progress data to avoid ObjectId issues
        cleaned_progress = []
        for prog in progress_list:
            if "_id" in prog:
                del prog["_id"]  # Remove MongoDB ObjectId
            cleaned_progress.append(prog)
        return cleaned_progress

# Comment endpoints
@api_router.post("/lessons/{lesson_id}/comments")
async def create_comment(
    lesson_id: str,
    comment_data: CommentCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    # Check if user has access to the lesson
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check if user has access to the course
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    # Si c'est une réponse, vérifier que le commentaire parent existe
    if comment_data.parent_id:
        parent_comment = await db.comments.find_one({"id": comment_data.parent_id})
        if not parent_comment:
            raise HTTPException(status_code=404, detail="Parent comment not found")
        if parent_comment["lesson_id"] != lesson_id:
            raise HTTPException(status_code=400, detail="Parent comment not in same lesson")
    
    comment = Comment(
        lesson_id=lesson_id,
        course_id=lesson["course_id"],
        user_id=current_user.id,
        user_name=f"{current_user.first_name} {current_user.name}".strip() or current_user.name,
        user_role=current_user.role,
        content=comment_data.content,
        parent_id=comment_data.parent_id
    )
    
    await db.comments.insert_one(comment.dict())
    
    # Créer des notifications pour les utilisateurs concernés
    if comment_data.parent_id:
        # C'est une réponse - notifier l'auteur du commentaire parent
        parent_comment = await db.comments.find_one({"id": comment_data.parent_id})
        if parent_comment and parent_comment["user_id"] != current_user.id:
            await create_notification(
                user_id=parent_comment["user_id"],
                type="reply",
                title="Nouvelle réponse 💬",
                message=f"{comment.user_name} a répondu à votre commentaire",
                related_id=comment.id,
                related_type="comment",
                from_user_id=current_user.id,
                from_user_name=comment.user_name
            )
    else:
        # Nouveau commentaire - notifier tous les participants à la discussion et le professeur
        course = await db.courses.find_one({"id": lesson["course_id"]})
        if course and course.get("teacher_id") and course["teacher_id"] != current_user.id:
            await create_notification(
                user_id=course["teacher_id"],
                type="comment",
                title="Nouveau commentaire 📝",
                message=f"{comment.user_name} a commenté la leçon '{lesson['title']}'",
                related_id=comment.id,
                related_type="comment",
                from_user_id=current_user.id,
                from_user_name=comment.user_name
            )
        
        # Notifier aussi les autres participants uniques (pas l'auteur actuel)
        other_commenters = await db.comments.find({
            "lesson_id": lesson_id,
            "user_id": {"$ne": current_user.id},
            "parent_id": None  # Seulement les auteurs de commentaires principaux
        }).distinct("user_id")
        
        for commenter_id in other_commenters:
            if commenter_id != course.get("teacher_id"):  # Éviter double notification au professeur
                await create_notification(
                    user_id=commenter_id,
                    type="comment", 
                    title="Nouveau commentaire 📝",
                    message=f"{comment.user_name} a aussi commenté la leçon '{lesson['title']}'",
                    related_id=comment.id,
                    related_type="comment",
                    from_user_id=current_user.id,
                    from_user_name=comment.user_name
                )
    
    return comment

@api_router.get("/lessons/{lesson_id}/comments")
async def get_comments(lesson_id: str, current_user: UserResponse = Depends(get_current_user)):
    # Check if user has access to the lesson
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check access permissions
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    comments = await db.comments.find({"lesson_id": lesson_id}).sort("created_at", 1).to_list(1000)
    
    # Enrichir les commentaires avec les likes et organiser les réponses
    enriched_comments = []
    for comment in comments:
        if "_id" in comment:
            del comment["_id"]
        
        # Compter les likes pour ce commentaire
        likes_count = await db.comment_likes.count_documents({"comment_id": comment["id"]})
        comment["likes_count"] = likes_count
        
        # Vérifier si l'utilisateur actuel a liké ce commentaire
        user_liked = await db.comment_likes.find_one({
            "comment_id": comment["id"], 
            "user_id": current_user.id
        })
        comment["user_liked"] = user_liked is not None
        
        enriched_comments.append(comment)
    
    # Organiser les commentaires avec leurs réponses
    comments_with_replies = []
    comment_map = {c["id"]: c for c in enriched_comments}
    
    for comment in enriched_comments:
        if not comment.get("parent_id"):  # Commentaire parent
            comment["replies"] = []
            comments_with_replies.append(comment)
    
    # Ajouter les réponses aux commentaires parents
    for comment in enriched_comments:
        if comment.get("parent_id"):  # Réponse
            parent = comment_map.get(comment["parent_id"])
            if parent and "replies" in parent:
                parent["replies"].append(comment)
    
    return comments_with_replies

# Comment likes endpoints
@api_router.post("/comments/{comment_id}/like")
async def toggle_comment_like(comment_id: str, current_user: UserResponse = Depends(get_current_user)):
    # Vérifier que le commentaire existe
    comment = await db.comments.find_one({"id": comment_id})
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")
    
    # Vérifier l'accès à la leçon
    lesson = await db.lessons.find_one({"id": comment["lesson_id"]})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Vérifier les permissions d'accès
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    # Vérifier si l'utilisateur a déjà liké ce commentaire
    existing_like = await db.comment_likes.find_one({
        "comment_id": comment_id,
        "user_id": current_user.id
    })
    
    if existing_like:
        # Unlike: supprimer le like
        await db.comment_likes.delete_one({
            "comment_id": comment_id,
            "user_id": current_user.id
        })
        liked = False
    else:
        # Like: ajouter le like
        like = CommentLike(
            comment_id=comment_id,
            user_id=current_user.id
        )
        await db.comment_likes.insert_one(like.dict())
        liked = True
        
        # Créer une notification pour l'auteur du commentaire (seulement si ce n'est pas soi-même)
        if comment["user_id"] != current_user.id:
            await create_notification(
                user_id=comment["user_id"],
                type="like",
                title="Nouveau like ❤️",
                message=f"{current_user.name} a aimé votre commentaire",
                related_id=comment_id,
                related_type="comment",
                from_user_id=current_user.id,
                from_user_name=current_user.name
            )
    
    # Compter le nombre total de likes
    likes_count = await db.comment_likes.count_documents({"comment_id": comment_id})
    
    return {
        "liked": liked,
        "likes_count": likes_count
    }

# Notifications endpoints
async def create_notification(user_id: str, type: str, title: str, message: str, 
                            related_id: str, related_type: str, from_user_id: str, from_user_name: str):
    """Créer une notification pour un utilisateur"""
    # Vérifier les paramètres de notification de l'utilisateur
    settings = await db.notification_settings.find_one({"user_id": user_id})
    if settings:
        # Vérifier si l'utilisateur veut recevoir ce type de notification
        if type == "like" and not settings.get("likes_notifications", True):
            return
        elif type == "comment" and not settings.get("comments_notifications", True):
            return
        elif type == "reply" and not settings.get("replies_notifications", True):
            return
    
    notification = Notification(
        user_id=user_id,
        type=type,
        title=title,
        message=message,
        related_id=related_id,
        related_type=related_type,
        from_user_id=from_user_id,
        from_user_name=from_user_name
    )
    
    await db.notifications.insert_one(notification.dict())

@api_router.get("/notifications")
async def get_notifications(current_user: UserResponse = Depends(get_current_user)):
    """Récupérer les notifications de l'utilisateur"""
    notifications = await db.notifications.find({
        "user_id": current_user.id
    }).sort("created_at", -1).limit(50).to_list(50)
    
    # Nettoyer les données
    cleaned_notifications = []
    for notif in notifications:
        if "_id" in notif:
            del notif["_id"]
        cleaned_notifications.append(notif)
    
    return cleaned_notifications

@api_router.put("/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str, current_user: UserResponse = Depends(get_current_user)):
    """Marquer une notification comme lue"""
    result = await db.notifications.update_one(
        {"id": notification_id, "user_id": current_user.id},
        {"$set": {"read": True}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notification not found")
    
    return {"message": "Notification marked as read"}

@api_router.get("/comments/{comment_id}")
async def get_comment_details(comment_id: str, current_user: UserResponse = Depends(get_current_user)):
    """Get comment details for notification redirection"""
    try:
        comment = await db.comments.find_one({"id": comment_id})
        if not comment:
            raise HTTPException(status_code=404, detail="Comment not found")
        
        # Remove _id for JSON serialization
        if "_id" in comment:
            del comment["_id"]
        
        return comment
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to get comment details")

@api_router.get("/lessons/{lesson_id}")
async def get_lesson_details(lesson_id: str, current_user: UserResponse = Depends(get_current_user)):
    """Get lesson details for notification redirection"""
    try:
        lesson = await db.lessons.find_one({"id": lesson_id})
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        
        # Remove _id for JSON serialization
        if "_id" in lesson:
            del lesson["_id"]
        
        return lesson
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to get lesson details")

@api_router.put("/notifications/mark-all-read")
async def mark_all_notifications_read(current_user: UserResponse = Depends(get_current_user)):
    """Marquer toutes les notifications comme lues"""
    try:
        result = await db.notifications.update_many(
            {"user_id": current_user.id, "read": False},
            {"$set": {"read": True}}
        )
        return {"message": f"Marked {result.modified_count} notifications as read"}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to mark all notifications as read")

@api_router.get("/notifications/unread-count")
async def get_unread_notifications_count(current_user: UserResponse = Depends(get_current_user)):
    """Compter les notifications non lues"""
    count = await db.notifications.count_documents({
        "user_id": current_user.id,
        "read": False
    })
    
    return {"unread_count": count}

# Notification settings endpoints
@api_router.get("/notification-settings")
async def get_notification_settings(current_user: UserResponse = Depends(get_current_user)):
    """Récupérer les paramètres de notification de l'utilisateur"""
    settings = await db.notification_settings.find_one({"user_id": current_user.id})
    
    if not settings:
        # Créer des paramètres par défaut
        default_settings = NotificationSettings(user_id=current_user.id)
        await db.notification_settings.insert_one(default_settings.dict())
        settings = default_settings.dict()
    
    if "_id" in settings:
        del settings["_id"]
    
    return settings

@api_router.put("/notification-settings")
async def update_notification_settings(
    settings: dict, 
    current_user: UserResponse = Depends(get_current_user)
):
    """Mettre à jour les paramètres de notification"""
    allowed_fields = ["comments_notifications", "replies_notifications", "likes_notifications"]
    update_data = {k: v for k, v in settings.items() if k in allowed_fields}
    update_data["updated_at"] = datetime.utcnow()
    
    # Créer ou mettre à jour
    await db.notification_settings.update_one(
        {"user_id": current_user.id},
        {"$set": update_data},
        upsert=True
    )
    
    return {"message": "Notification settings updated"}

# Quiz endpoints
@api_router.post("/lessons/{lesson_id}/quiz")
async def create_quiz(
    lesson_id: str,
    quiz_data: QuizCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create quizzes")
    
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check if teacher owns the course
    course = await db.courses.find_one({
        "id": lesson["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    quiz = Quiz(
        lesson_id=lesson_id,
        course_id=lesson["course_id"],
        teacher_id=current_user.id,
        title=quiz_data.title,
        questions=quiz_data.questions
    )
    
    await db.quizzes.insert_one(quiz.dict())
    return quiz

@api_router.put("/lessons/{lesson_id}/quiz")
async def update_quiz(
    lesson_id: str,
    quiz_data: QuizCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can update quizzes")
    
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check if teacher owns the course
    course = await db.courses.find_one({
        "id": lesson["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    # Check if quiz exists
    existing_quiz = await db.quizzes.find_one({"lesson_id": lesson_id})
    if not existing_quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")
    
    # Update quiz
    update_data = {
        "title": quiz_data.title,
        "questions": quiz_data.questions,
        "updated_at": datetime.utcnow()
    }
    
    await db.quizzes.update_one(
        {"lesson_id": lesson_id},
        {"$set": update_data}
    )
    
    # Return updated quiz
    updated_quiz = await db.quizzes.find_one({"lesson_id": lesson_id})
    if "_id" in updated_quiz:
        del updated_quiz["_id"]
    
    return Quiz(**updated_quiz)

@api_router.get("/lessons/{lesson_id}/quiz")
async def get_quiz(lesson_id: str, current_user: UserResponse = Depends(get_current_user)):
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check access permissions
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    elif current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    
    quiz = await db.quizzes.find_one({"lesson_id": lesson_id})
    if not quiz:
        return None
    
    if "_id" in quiz:
        del quiz["_id"]
    
    return Quiz(**quiz)

@api_router.post("/lessons/{lesson_id}/quiz/attempt")
async def submit_quiz_attempt(
    lesson_id: str,
    answers: List[dict],
    current_user: UserResponse = Depends(get_current_user)
):
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can submit quiz attempts")
    
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Check enrollment
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id, 
        "course_id": lesson["course_id"]
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Get the quiz
    quiz = await db.quizzes.find_one({"lesson_id": lesson_id})
    if not quiz:
        raise HTTPException(status_code=404, detail="No quiz found for this lesson")
    
    # Calculate score
    score = 0
    max_score = len(quiz["questions"])
    
    for i, answer in enumerate(answers):
        if i < len(quiz["questions"]):
            correct_answer = quiz["questions"][i].get("correct_answer")
            if answer.get("answer") == correct_answer:
                score += 1
    
    percentage = (score / max_score * 100) if max_score > 0 else 0
    
    quiz_attempt = QuizAttempt(
        quiz_id=quiz["id"],
        lesson_id=lesson_id,
        course_id=lesson["course_id"],
        student_id=current_user.id,
        answers=answers,
        score=score,
        max_score=max_score,
        percentage=percentage
    )
    
    await db.quiz_attempts.insert_one(quiz_attempt.dict())
    return quiz_attempt

@api_router.get("/lessons/{lesson_id}/quiz/attempts")
async def get_quiz_attempts(lesson_id: str, current_user: UserResponse = Depends(get_current_user)):
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    if current_user.role == UserRole.TEACHER:
        # Teacher can see all attempts for their course
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
        
        attempts = await db.quiz_attempts.find({"lesson_id": lesson_id}).to_list(1000)
        
        # Enrichir chaque tentative avec le nom de l'étudiant
        enriched_attempts = []
        for attempt in attempts:
            if "_id" in attempt:
                del attempt["_id"]
            
            # Récupérer les informations de l'étudiant
            student = await db.users.find_one({"id": attempt.get("student_id")})
            if student:
                # Préparer les données pour la rétrocompatibilité
                ensure_user_fields(student)
                
                # Ajouter les informations de l'étudiant à la tentative
                attempt["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
                attempt["student_email"] = student.get('email', '')
            else:
                attempt["student_name"] = "Étudiant"
                attempt["student_email"] = ""
            
            enriched_attempts.append(attempt)
        
        return enriched_attempts
    else:
        # Student can only see their own attempts
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        attempts = await db.quiz_attempts.find({
            "lesson_id": lesson_id, 
            "student_id": current_user.id
        }).to_list(1000)
        
        # Clean attempts data for students (no need to enrich with names)
        cleaned_attempts = []
        for attempt in attempts:
            if "_id" in attempt:
                del attempt["_id"]
            cleaned_attempts.append(attempt)
        
        return cleaned_attempts

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

# Helper functions for admin authorization
def require_admin(current_user: UserResponse):
    """Helper function to ensure user is admin"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Administrator access required")

def require_admin_or_teacher(current_user: UserResponse):
    """Helper function to ensure user is admin or teacher"""
    if current_user.role not in [UserRole.ADMIN, UserRole.TEACHER]:
        raise HTTPException(status_code=403, detail="Administrator or teacher access required")

# Admin endpoints

# Migration endpoint - À exécuter une seule fois pour migrer les données existantes
@api_router.post("/admin/migrate-to-chapters")
async def migrate_to_chapters(current_user: UserResponse = Depends(get_current_user)):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only administrators can run migrations")
    
    try:
        # Pour chaque cours existant, créer un chapitre par défaut
        courses = await db.courses.find().to_list(1000)
        migrated_courses = 0
        migrated_lessons = 0
        
        for course in courses:
            course_id = course["id"]
            
            # Vérifier s'il existe déjà des chapitres pour ce cours
            existing_chapters = await db.chapters.count_documents({"course_id": course_id})
            
            if existing_chapters == 0:
                # Créer un chapitre par défaut
                default_chapter = Chapter(
                    course_id=course_id,
                    title="Contenu principal",
                    description="Chapitre créé automatiquement lors de la migration",
                    order=1
                )
                
                await db.chapters.insert_one(default_chapter.dict())
                chapter_id = default_chapter.id
                
                # Migrer toutes les leçons de ce cours vers le chapitre par défaut
                lessons = await db.lessons.find({"course_id": course_id}).to_list(1000)
                
                for lesson in lessons:
                    # Ajouter le chapter_id à la leçon
                    await db.lessons.update_one(
                        {"id": lesson["id"]},
                        {"$set": {
                            "chapter_id": chapter_id,
                            "updated_at": datetime.utcnow()
                        }}
                    )
                    migrated_lessons += 1
                
                # Migrer la progression pour inclure chapter_id
                progress_records = await db.progress.find({"course_id": course_id}).to_list(1000)
                for progress in progress_records:
                    # Trouver la leçon correspondante pour obtenir le chapter_id
                    lesson = await db.lessons.find_one({"id": progress["lesson_id"]})
                    if lesson and lesson.get("chapter_id"):
                        await db.progress.update_one(
                            {"id": progress["id"]},
                            {"$set": {
                                "chapter_id": lesson["chapter_id"],
                                "updated_at": datetime.utcnow()
                            }}
                        )
                
                migrated_courses += 1
        
        return {
            "message": "Migration completed successfully",
            "migrated_courses": migrated_courses,
            "migrated_lessons": migrated_lessons
        }
        
    except Exception as e:
        logger.error(f"Migration failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Migration failed: {str(e)}")

@api_router.get("/admin/dashboard-stats")
async def get_admin_dashboard_stats(current_user: UserResponse = Depends(get_current_user)):
    """Get dashboard statistics for admin"""
    require_admin(current_user)
    
    try:
        # Count users by role
        total_users = await db.users.count_documents({})
        total_students = await db.users.count_documents({"role": "student"})
        total_teachers = await db.users.count_documents({"role": "teacher"})
        total_admins = await db.users.count_documents({"role": "admin"})
        
        # Count teachers by status
        pending_teachers = await db.users.count_documents({"role": "teacher", "status": "pending"})
        active_teachers = await db.users.count_documents({"role": "teacher", "status": "active"})
        rejected_teachers = await db.users.count_documents({"role": "teacher", "status": "rejected"})
        
        # Count courses and lessons
        total_courses = await db.courses.count_documents({})
        total_lessons = await db.lessons.count_documents({})
        
        # Count enrollments
        total_enrollments = await db.enrollments.count_documents({})
        
        # Count quiz attempts
        total_quiz_attempts = await db.quiz_attempts.count_documents({})
        
        # Get recent activities (last 7 days)
        seven_days_ago = datetime.utcnow() - timedelta(days=7)
        recent_users = await db.users.count_documents({"created_at": {"$gte": seven_days_ago}})
        recent_courses = await db.courses.count_documents({"created_at": {"$gte": seven_days_ago}})
        recent_enrollments = await db.enrollments.count_documents({"enrolled_at": {"$gte": seven_days_ago}})
        
        return {
            "users": {
                "total": total_users,
                "students": total_students,
                "teachers": total_teachers,
                "admins": total_admins,
                "recent": recent_users
            },
            "teachers": {
                "total": total_teachers,
                "pending": pending_teachers,
                "active": active_teachers,
                "rejected": rejected_teachers
            },
            "courses": {
                "total": total_courses,
                "recent": recent_courses
            },
            "lessons": {
                "total": total_lessons
            },
            "enrollments": {
                "total": total_enrollments,
                "recent": recent_enrollments
            },
            "quiz_attempts": {
                "total": total_quiz_attempts
            }
        }
    except Exception as e:
        logger.error(f"Error getting admin dashboard stats: {e}")
        raise HTTPException(status_code=500, detail="Failed to get dashboard statistics")

@api_router.get("/admin/users")
async def get_all_users(current_user: UserResponse = Depends(get_current_user)):
    """Get all users for admin management"""
    require_admin(current_user)
    
    try:
        users = await db.users.find({}).to_list(1000)
        cleaned_users = []
        for user in users:
            if "_id" in user:
                del user["_id"]
            # Remove password from response
            if "password" in user:
                del user["password"]
            cleaned_users.append(user)
        return cleaned_users
    except Exception as e:
        logger.error(f"Error getting all users: {e}")
        raise HTTPException(status_code=500, detail="Failed to get users")

@api_router.put("/admin/users/{user_id}")
async def update_user_by_admin(
    user_id: str, 
    update_data: dict,
    current_user: UserResponse = Depends(get_current_user)
):
    """Update any user as admin"""
    require_admin(current_user)
    
    try:
        # Hash password if provided
        if "password" in update_data and update_data["password"]:
            # Only hash if password is not empty
            update_data["password"] = hash_password(update_data["password"])
        elif "password" in update_data and not update_data["password"]:
            # If password is empty, remove it from update_data (don't update password)
            del update_data["password"]
        
        # Add update timestamp
        update_data["updated_at"] = datetime.utcnow()
        
        result = await db.users.update_one(
            {"id": user_id},
            {"$set": update_data}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Return updated user
        updated_user = await db.users.find_one({"id": user_id})
        if "_id" in updated_user:
            del updated_user["_id"]
        if "password" in updated_user:
            del updated_user["password"]
        
        return updated_user
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating user {user_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to update user")

@api_router.delete("/admin/users/{user_id}")
async def delete_user_by_admin(
    user_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Delete any user as admin"""
    require_admin(current_user)
    
    try:
        # Don't allow admin to delete themselves
        if user_id == current_user.id:
            raise HTTPException(status_code=400, detail="Cannot delete your own account")
        
        # Check if user exists
        user = await db.users.find_one({"id": user_id})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Delete user and associated data
        await db.users.delete_one({"id": user_id})
        
        # Clean up associated data
        if user["role"] == "teacher":
            # Delete courses created by this teacher
            teacher_courses = await db.courses.find({"teacher_id": user_id}).to_list(1000)
            for course in teacher_courses:
                course_id = course["id"]
                # Delete lessons, enrollments, progress, etc.
                await db.lessons.delete_many({"course_id": course_id})
                await db.enrollments.delete_many({"course_id": course_id})
                await db.progress.delete_many({"course_id": course_id})
                await db.quizzes.delete_many({"course_id": course_id})
                await db.quiz_attempts.delete_many({"course_id": course_id})
                await db.comments.delete_many({"course_id": course_id})
            await db.courses.delete_many({"teacher_id": user_id})
        elif user["role"] == "student":
            # Delete student's enrollments, progress, etc.
            await db.enrollments.delete_many({"student_id": user_id})
            await db.progress.delete_many({"student_id": user_id})
            await db.quiz_attempts.delete_many({"student_id": user_id})
            await db.comments.delete_many({"student_id": user_id})
        
        return {"message": f"User {user['name']} deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting user {user_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete user")

@api_router.get("/admin/courses")
async def get_all_courses_admin(current_user: UserResponse = Depends(get_current_user)):
    """Get all courses for admin"""
    require_admin(current_user)
    
    try:
        courses = await db.courses.find({}).to_list(1000)
        cleaned_courses = []
        for course in courses:
            if "_id" in course:
                del course["_id"]
            # Add teacher name
            teacher = await db.users.find_one({"id": course.get("teacher_id")})
            course["teacher_name"] = teacher.get("name", "Unknown") if teacher else "Unknown"
            cleaned_courses.append(course)
        return cleaned_courses
    except Exception as e:
        logger.error(f"Error getting all courses: {e}")
        raise HTTPException(status_code=500, detail="Failed to get courses")

@api_router.delete("/admin/courses/{course_id}")
async def delete_course_by_admin(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Delete any course as admin"""
    require_admin(current_user)
    
    try:
        # Check if course exists
        course = await db.courses.find_one({"id": course_id})
        if not course:
            raise HTTPException(status_code=404, detail="Course not found")
        
        # Delete course and all associated data
        await db.courses.delete_one({"id": course_id})
        await db.lessons.delete_many({"course_id": course_id})
        await db.enrollments.delete_many({"course_id": course_id})
        await db.progress.delete_many({"course_id": course_id})
        await db.quizzes.delete_many({"course_id": course_id})
        await db.quiz_attempts.delete_many({"course_id": course_id})
        await db.comments.delete_many({"course_id": course_id})
        
        return {"message": f"Course '{course['title']}' deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting course {course_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete course")

@api_router.post("/admin/create-user")
async def create_user_by_admin(
    user_data: UserCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Create a new user as admin"""
    require_admin(current_user)
    
    try:
        # Check if user already exists
        existing_user = await db.users.find_one({"email": user_data.email})
        if existing_user:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        # Create user
        user_dict = user_data.dict()
        user_dict["password"] = hash_password(user_data.password)
        user = User(**user_dict)
        
        await db.users.insert_one(user.dict())
        
        # Send welcome email (don't fail if email fails)
        try:
            send_welcome_email(user.email, user.name)
            logger.info(f"Welcome email sent to {user.email}")
        except Exception as e:
            logger.warning(f"Failed to send welcome email to {user.email}: {str(e)}")
        
        # Remove password from response
        user_response = user.dict()
        if "password" in user_response:
            del user_response["password"]
        
        return user_response
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating user: {e}")
        raise HTTPException(status_code=500, detail="Failed to create user")

# Teacher Validation Endpoints
@api_router.get("/admin/pending-teachers")
async def get_pending_teachers(current_user: UserResponse = Depends(get_current_user)):
    """Get list of teachers pending validation"""
    require_admin(current_user)
    
    try:
        cursor = db.users.find({
            "role": "teacher",
            "status": "pending"
        })
        
        teachers = []
        async for teacher in cursor:
            if "_id" in teacher:
                del teacher["_id"]
            if "password" in teacher:
                del teacher["password"]
            teachers.append(teacher)
        
        return teachers
    except Exception as e:
        logger.error(f"Error fetching pending teachers: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch pending teachers")

@api_router.post("/admin/approve-teacher/{teacher_id}")
async def approve_teacher(
    teacher_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Approve a pending teacher"""
    require_admin(current_user)
    
    try:
        # Find the teacher
        teacher = await db.users.find_one({"id": teacher_id})
        if not teacher:
            raise HTTPException(status_code=404, detail="Teacher not found")
        
        if teacher["role"] != "teacher":
            raise HTTPException(status_code=400, detail="User is not a teacher")
        
        if teacher["status"] != "pending":
            raise HTTPException(status_code=400, detail="Teacher is not in pending status")
        
        # Update status to active
        await db.users.update_one(
            {"id": teacher_id},
            {"$set": {"status": "active", "updated_at": datetime.utcnow()}}
        )
        
        # Send approval email
        try:
            send_teacher_approved_email(teacher["email"], teacher["name"])
            logger.info(f"Teacher approval email sent to {teacher['email']}")
        except Exception as e:
            logger.warning(f"Failed to send approval email to {teacher['email']}: {str(e)}")
        
        return {"message": f"Teacher {teacher['name']} approved successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error approving teacher {teacher_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to approve teacher")

@api_router.post("/admin/reject-teacher/{teacher_id}")
async def reject_teacher(
    teacher_id: str,
    rejection_data: dict,
    current_user: UserResponse = Depends(get_current_user)
):
    """Reject a pending teacher"""
    require_admin(current_user)
    
    try:
        # Find the teacher
        teacher = await db.users.find_one({"id": teacher_id})
        if not teacher:
            raise HTTPException(status_code=404, detail="Teacher not found")
        
        if teacher["role"] != "teacher":
            raise HTTPException(status_code=400, detail="User is not a teacher")
        
        if teacher["status"] != "pending":
            raise HTTPException(status_code=400, detail="Teacher is not in pending status")
        
        reason = rejection_data.get("reason", "")
        
        # Update status to rejected
        await db.users.update_one(
            {"id": teacher_id},
            {"$set": {"status": "rejected", "updated_at": datetime.utcnow()}}
        )
        
        # Send rejection email
        try:
            send_teacher_rejected_email(teacher["email"], teacher["name"], reason)
            logger.info(f"Teacher rejection email sent to {teacher['email']}")
        except Exception as e:
            logger.warning(f"Failed to send rejection email to {teacher['email']}: {str(e)}")
        
        return {"message": f"Teacher {teacher['name']} rejected successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error rejecting teacher {teacher_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to reject teacher")

# Admin-specific endpoints for course viewing
@api_router.get("/admin/courses/{course_id}/complete-details")
async def get_course_complete_details_admin(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Get complete course details for admin (chapters, lessons, students)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        # Get course basic info
        course = await db.courses.find_one({"id": course_id})
        if not course:
            raise HTTPException(status_code=404, detail="Course not found")
        
        # Get chapters
        chapters_cursor = db.chapters.find({"course_id": course_id}).sort("order", 1)
        chapters = await chapters_cursor.to_list(length=None)
        
        # For each chapter, get its lessons
        for chapter in chapters:
            if "_id" in chapter:
                del chapter["_id"]
            
            lessons_cursor = db.lessons.find({"chapter_id": chapter["id"]}).sort("order", 1)
            lessons = await lessons_cursor.to_list(length=None)
            
            for lesson in lessons:
                if "_id" in lesson:
                    del lesson["_id"]
            
            chapter["lessons"] = lessons
        
        # Get enrolled students with progress
        progress_cursor = db.progress.find({"course_id": course_id})
        progress_data = await progress_cursor.to_list(length=None)
        
        # Get enrolled students (this gives us the actual enrollment count)
        enrollments_cursor = db.enrollments.find({"course_id": course_id})
        enrollments_data = await enrollments_cursor.to_list(length=None)
        
        # Create a comprehensive student list combining enrollments and progress
        enrolled_students = {}
        
        # First, add all enrolled students
        for enrollment in enrollments_data:
            if "_id" in enrollment:
                del enrollment["_id"]
            
            student_id = enrollment["student_id"]
            student = await db.users.find_one({"id": student_id})
            if student:
                student = ensure_user_fields(student)
                enrolled_students[student_id] = {
                    "student_id": student_id,
                    "student_name": f"{student.get('first_name', '')} {student.get('name', '')}".strip(),
                    "student_email": student.get("email", ""),
                    "enrolled_at": enrollment.get("enrolled_at"),
                    "has_progress": False,
                    "progress_data": []
                }
        
        # Then, enrich with progress data for students who have it
        for progress in progress_data:
            if "_id" in progress:
                del progress["_id"]
            
            student_id = progress["student_id"]
            
            # If we already have this student from enrollments, update with progress
            if student_id in enrolled_students:
                enrolled_students[student_id]["has_progress"] = True
                enrolled_students[student_id]["progress_data"].append(progress)
            else:
                # This shouldn't happen (progress without enrollment), but let's handle it
                student = await db.users.find_one({"id": student_id})
                if student:
                    student = ensure_user_fields(student)
                    enrolled_students[student_id] = {
                        "student_id": student_id,
                        "student_name": f"{student.get('first_name', '')} {student.get('name', '')}".strip(),
                        "student_email": student.get("email", ""),
                        "enrolled_at": None,
                        "has_progress": True,
                        "progress_data": [progress]
                    }
        
        # Convert to list for response
        students_list = list(enrolled_students.values())
        
        # Remove _id from course
        if "_id" in course:
            del course["_id"]
        
        return {
            "course": course,
            "chapters": chapters,
            "progress": students_list  # This now contains all enrolled students, not just those with progress
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting complete course details: {e}")
        raise HTTPException(status_code=500, detail="Failed to get course details")

@api_router.get("/admin/courses/{course_id}/progress")
async def get_course_progress_admin(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Get course progress for admin view"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        # Get all progress records for the course
        progress_cursor = db.progress.find({"course_id": course_id})
        progress_data = await progress_cursor.to_list(length=None)
        
        # Enrich with student information
        for progress in progress_data:
            if "_id" in progress:
                del progress["_id"]
            
            student = await db.users.find_one({"id": progress["student_id"]})
            if student:
                student = ensure_user_fields(student)
                progress["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
                progress["student_email"] = student.get("email", "")
        
        return progress_data
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting course progress for admin: {e}")
        raise HTTPException(status_code=500, detail="Failed to get course progress")

@api_router.get("/admin/chapters/{chapter_id}/lessons")
async def get_chapter_lessons_admin(
    chapter_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Get lessons for a chapter (admin access)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        # Get all lessons for the chapter
        lessons_cursor = db.lessons.find({"chapter_id": chapter_id}).sort("order", 1)
        lessons = await lessons_cursor.to_list(length=None)
        
        for lesson in lessons:
            if "_id" in lesson:
                del lesson["_id"]
        
        return lessons
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting chapter lessons for admin: {e}")
        raise HTTPException(status_code=500, detail="Failed to get chapter lessons")

# User Profile Management Endpoints
@api_router.get("/profile")
async def get_user_profile(current_user: UserResponse = Depends(get_current_user)):
    """Get current user's profile"""
    try:
        user = await db.users.find_one({"id": current_user.id})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        if "_id" in user:
            del user["_id"]
        if "password" in user:
            del user["password"]
        
        # Ensure backward compatibility
        user = ensure_user_fields(user)
        
        return UserResponse(**user)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching user profile: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch user profile")

@api_router.put("/profile")
async def update_user_profile(
    profile_data: UserProfileUpdate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Update current user's profile"""
    try:
        # Verify that the user can't change their email to one that already exists
        if profile_data.email != current_user.email:
            existing_user = await db.users.find_one({"email": profile_data.email})
            if existing_user:
                raise HTTPException(status_code=400, detail="Email already in use")
        
        # Prepare update data
        update_data = {
            "name": profile_data.name,
            "first_name": profile_data.first_name,
            "email": profile_data.email,
            "updated_at": datetime.utcnow()
        }
        
        # Only update profile picture if provided
        if profile_data.profile_picture:
            update_data["profile_picture"] = profile_data.profile_picture
        
        # Update user in database
        result = await db.users.update_one(
            {"id": current_user.id},
            {"$set": update_data}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Return updated user
        updated_user = await db.users.find_one({"id": current_user.id})
        if "_id" in updated_user:
            del updated_user["_id"]
        if "password" in updated_user:
            del updated_user["password"]
        
        # Ensure backward compatibility
        updated_user = ensure_user_fields(updated_user)
        
        return UserResponse(**updated_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating user profile: {e}")
        raise HTTPException(status_code=500, detail="Failed to update user profile")

# Health check endpoint
@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.utcnow()}

# Endpoint de test pour les emails (développement seulement)
@api_router.post("/test/send-email")
async def test_send_email(request: dict):
    """Endpoint de test pour tester l'envoi d'emails via SendGrid"""
    try:
        email = request.get("email")
        if not email:
            raise HTTPException(status_code=400, detail="Email requis")
        
        # Test d'envoi d'email de réinitialisation
        test_code = "123456"
        send_reset_email(email, test_code)
        
        return {
            "message": f"Email de test envoyé avec succès à {email}",
            "test_code": test_code,
            "timestamp": datetime.utcnow()
        }
    except EmailDeliveryError as e:
        raise HTTPException(status_code=500, detail=f"Erreur SendGrid: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur: {str(e)}")

# Freemium endpoints

@api_router.get("/courses/{course_id}/access")
async def get_course_access(course_id: str, current_user: UserResponse = Depends(get_current_user)):
    """Récupère l'accès d'un étudiant à un cours (chapitres accessibles)"""
    if current_user.role not in [UserRole.STUDENT, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only students can check course access")
    
    # Admin a accès à tout
    if current_user.role == UserRole.ADMIN:
        chapters = await db.chapters.find({"course_id": course_id}).to_list(1000)
        chapter_ids = [ch["id"] for ch in chapters]
        return CourseAccess(
            course_id=course_id,
            student_id=current_user.id,
            has_full_access=True,
            accessible_chapters=chapter_ids,
            purchased_chapters=chapter_ids
        )
    
    access = await get_student_course_access(current_user.id, course_id)
    return access

@api_router.get("/courses/{course_id}/pricing")
async def get_course_pricing(course_id: str, current_user: UserResponse = Depends(get_current_user)):
    """Récupère les informations de prix d'un cours"""
    pricing = await calculate_course_pricing(course_id)
    if not pricing:
        raise HTTPException(status_code=404, detail="Course not found")
    return pricing

@api_router.post("/courses/{course_id}/purchase")
async def submit_payment(
    course_id: str, 
    payment_data: PaymentSubmission,
    current_user: UserResponse = Depends(get_current_user)
):
    """Soumettre un paiement pour un cours ou chapitre"""
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can make purchases")
    
    # Vérifier que le cours existe
    course = await db.courses.find_one({"id": course_id})
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    
    # Vérifier si l'étudiant est inscrit au cours
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id,
        "course_id": course_id
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Déterminer le type d'achat et le montant
    purchase_type = PurchaseType.FULL_COURSE
    amount = course.get("full_price", 75.0)
    chapter_id = None
    
    if payment_data.chapter_id:
        # Achat d'un chapitre spécifique
        chapter = await db.chapters.find_one({"id": payment_data.chapter_id, "course_id": course_id})
        if not chapter:
            raise HTTPException(status_code=404, detail="Chapter not found")
        
        purchase_type = PurchaseType.CHAPTER
        amount = chapter.get("price", course.get("chapter_price", 15.0))
        chapter_id = payment_data.chapter_id
        
        # Vérifier que le chapitre n'est pas déjà acheté ou gratuit
        access = await get_student_course_access(current_user.id, course_id)
        if chapter_id in access.accessible_chapters:
            raise HTTPException(status_code=400, detail="Chapter already accessible")
    else:
        # Vérifier que la formation complète n'est pas déjà achetée
        existing_purchase = await db.purchases.find_one({
            "student_id": current_user.id,
            "course_id": course_id,
            "purchase_type": PurchaseType.FULL_COURSE,
            "status": {"$in": [PaymentStatus.PENDING, PaymentStatus.APPROVED]}
        })
        if existing_purchase:
            raise HTTPException(status_code=400, detail="Course already purchased or payment pending")
    
    # Créer l'achat
    purchase = Purchase(
        student_id=current_user.id,
        course_id=course_id,
        chapter_id=chapter_id,
        purchase_type=purchase_type,
        amount=amount
    )
    
    purchase_result = await db.purchases.insert_one(purchase.dict())
    purchase_id = purchase.id
    
    # Créer la transaction de paiement
    transaction = PaymentTransaction(
        purchase_id=purchase_id,
        student_id=current_user.id,
        payment_method=payment_data.payment_method,
        phone_number=payment_data.phone_number,
        transaction_reference=payment_data.transaction_reference,
        proof_image=payment_data.proof_image,
        notes=payment_data.notes
    )
    
    await db.payment_transactions.insert_one(transaction.dict())
    
    # TODO: Envoyer notification à l'admin
    
    return {
        "message": "Payment submitted successfully",
        "purchase_id": purchase_id,
        "transaction_id": transaction.id,
        "status": "pending",
        "amount": amount
    }

@api_router.get("/my-purchases")
async def get_my_purchases(current_user: UserResponse = Depends(get_current_user)):
    """Récupère l'historique des achats de l'utilisateur"""
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students have purchase history")
    
    purchases = await db.purchases.find({"student_id": current_user.id}).to_list(1000)
    
    # Enrichir avec les détails des cours et chapitres
    enriched_purchases = []
    for purchase in purchases:
        if "_id" in purchase:
            del purchase["_id"]
        
        # Récupérer le cours
        course = await db.courses.find_one({"id": purchase["course_id"]})
        if course:
            purchase["course_title"] = course.get("title", "Unknown")
        
        # Récupérer le chapitre si applicable
        if purchase.get("chapter_id"):
            chapter = await db.chapters.find_one({"id": purchase["chapter_id"]})
            if chapter:
                purchase["chapter_title"] = chapter.get("title", "Unknown")
        
        # Récupérer la transaction de paiement
        transaction = await db.payment_transactions.find_one({"purchase_id": purchase["id"]})
        if transaction:
            if "_id" in transaction:
                del transaction["_id"]
            purchase["payment_transaction"] = transaction
        
        enriched_purchases.append(purchase)
    
    return enriched_purchases

# Admin endpoints for freemium management

@api_router.get("/admin/pending-payments")
async def get_pending_payments(current_user: UserResponse = Depends(get_current_user)):
    """Récupère les paiements en attente de validation (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Récupérer tous les achats en attente
    pending_purchases = await db.purchases.find({"status": PaymentStatus.PENDING}).to_list(1000)
    
    enriched_payments = []
    for purchase in pending_purchases:
        if "_id" in purchase:
            del purchase["_id"]
        
        # Enrichir avec les informations de l'étudiant
        student = await db.users.find_one({"id": purchase["student_id"]})
        if student:
            ensure_user_fields(student)
            purchase["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
            purchase["student_email"] = student.get('email', '')
        
        # Enrichir avec les informations du cours
        course = await db.courses.find_one({"id": purchase["course_id"]})
        if course:
            purchase["course_title"] = course.get("title", "Unknown")
        
        # Enrichir avec les informations du chapitre si applicable
        if purchase.get("chapter_id"):
            chapter = await db.chapters.find_one({"id": purchase["chapter_id"]})
            if chapter:
                purchase["chapter_title"] = chapter.get("title", "Unknown")
        
        # Récupérer la transaction de paiement
        transaction = await db.payment_transactions.find_one({"purchase_id": purchase["id"]})
        if transaction:
            if "_id" in transaction:
                del transaction["_id"]
            purchase["payment_transaction"] = transaction
        
        enriched_payments.append(purchase)
    
    return enriched_payments

@api_router.put("/admin/purchases/{purchase_id}/approve")
async def approve_payment(
    purchase_id: str, 
    approval_data: PaymentApprovalData,
    current_user: UserResponse = Depends(get_current_user)
):
    """Approuver un paiement (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Vérifier que l'achat existe
    purchase = await db.purchases.find_one({"id": purchase_id})
    if not purchase:
        raise HTTPException(status_code=404, detail="Purchase not found")
    
    if purchase["status"] != PaymentStatus.PENDING:
        raise HTTPException(status_code=400, detail="Purchase is not pending")
    
    # Approuver l'achat
    await db.purchases.update_one(
        {"id": purchase_id},
        {"$set": {
            "status": PaymentStatus.APPROVED,
            "approved_at": datetime.utcnow(),
            "approved_by": current_user.id
        }}
    )
    
    # Mettre à jour la transaction
    await db.payment_transactions.update_one(
        {"purchase_id": purchase_id},
        {"$set": {
            "validated_by": current_user.id,
            "validated_at": datetime.utcnow(),
            "admin_notes": approval_data.admin_notes
        }}
    )
    
    # Envoyer email de confirmation à l'étudiant
    try:
        # Récupérer les informations nécessaires pour l'email
        student = await db.users.find_one({"id": purchase["student_id"]})
        course = await db.courses.find_one({"id": purchase["course_id"]})
        chapter = None
        
        if purchase.get("chapter_id"):
            chapter = await db.chapters.find_one({"id": purchase["chapter_id"]})
        
        if student and course:
            ensure_user_fields(student)
            student_name = f"{student.get('first_name', '')} {student.get('name', '')}".strip() or student.get('email', 'Étudiant')
            
            # Envoyer l'email de confirmation
            email_sent = send_purchase_approved_email(
                email=student.get('email'),
                name=student_name,
                course_title=course.get('title', 'Formation'),
                chapter_title=chapter.get('title') if chapter else None,
                amount=purchase.get('amount', 0.0),
                purchase_type=purchase.get('purchase_type', 'full_course')
            )
            
            if email_sent:
                logger.info(f"Purchase approval email sent to {student.get('email')}")
            else:
                logger.warning(f"Failed to send purchase approval email to {student.get('email')}")
        else:
            logger.error(f"Could not find student or course for purchase {purchase_id}")
    
    except Exception as e:
        # Ne pas faire échouer l'approbation si l'email échoue
        logger.error(f"Error sending purchase approval email for purchase {purchase_id}: {str(e)}")
    
    return {"message": "Payment approved successfully"}

@api_router.put("/admin/purchases/{purchase_id}/reject")
async def reject_payment(
    purchase_id: str,
    rejection_data: PaymentRejectionData,
    current_user: UserResponse = Depends(get_current_user)
):
    """Rejeter un paiement (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Vérifier que l'achat existe
    purchase = await db.purchases.find_one({"id": purchase_id})
    if not purchase:
        raise HTTPException(status_code=404, detail="Purchase not found")
    
    if purchase["status"] != PaymentStatus.PENDING:
        raise HTTPException(status_code=400, detail="Purchase is not pending")
    
    # Rejeter l'achat
    await db.purchases.update_one(
        {"id": purchase_id},
        {"$set": {
            "status": PaymentStatus.REJECTED,
            "approved_at": datetime.utcnow(),
            "approved_by": current_user.id
        }}
    )
    
    # Mettre à jour la transaction
    await db.payment_transactions.update_one(
        {"purchase_id": purchase_id},
        {"$set": {
            "validated_by": current_user.id,
            "validated_at": datetime.utcnow(),
            "admin_notes": rejection_data.admin_notes
        }}
    )
    
    # Envoyer email de rejet à l'étudiant
    try:
        # Récupérer les informations nécessaires pour l'email
        student = await db.users.find_one({"id": purchase["student_id"]})
        course = await db.courses.find_one({"id": purchase["course_id"]})
        chapter = None
        
        if purchase.get("chapter_id"):
            chapter = await db.chapters.find_one({"id": purchase["chapter_id"]})
        
        if student and course:
            ensure_user_fields(student)
            student_name = f"{student.get('first_name', '')} {student.get('name', '')}".strip() or student.get('email', 'Étudiant')
            
            # Envoyer l'email de rejet
            email_sent = send_purchase_rejected_email(
                email=student.get('email'),
                name=student_name,
                course_title=course.get('title', 'Formation'),
                chapter_title=chapter.get('title') if chapter else None,
                amount=purchase.get('amount', 0.0),
                admin_notes=rejection_data.admin_notes,
                purchase_type=purchase.get('purchase_type', 'full_course')
            )
            
            if email_sent:
                logger.info(f"Purchase rejection email sent to {student.get('email')}")
            else:
                logger.warning(f"Failed to send purchase rejection email to {student.get('email')}")
        else:
            logger.error(f"Could not find student or course for purchase {purchase_id}")
    
    except Exception as e:
        # Ne pas faire échouer le rejet si l'email échoue
        logger.error(f"Error sending purchase rejection email for purchase {purchase_id}: {str(e)}")
    
    return {"message": "Payment rejected"}

@api_router.put("/admin/courses/{course_id}/pricing")
async def update_course_pricing(
    course_id: str,
    pricing_data: CoursePricingData,
    current_user: UserResponse = Depends(get_current_user)
):
    """Mettre à jour les prix d'un cours (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Vérifier que le cours existe
    course = await db.courses.find_one({"id": course_id})
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    
    # Mettre à jour les prix
    await db.courses.update_one(
        {"id": course_id},
        {"$set": {
            "full_price": pricing_data.full_price,
            "chapter_price": pricing_data.chapter_price,
            "is_free": pricing_data.is_free,
            "updated_at": datetime.utcnow()
        }}
    )
    
    return {"message": "Course pricing updated successfully"}

# PDF Support Management Endpoints

@api_router.post("/lessons/{lesson_id}/pdf-support")
async def upload_pdf_support(
    lesson_id: str,
    file: UploadFile = File(...),
    display_name: str = Form(...),
    current_user: UserResponse = Depends(get_current_user)
):
    """Upload un support PDF pour une leçon (Professeur seulement)"""
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can upload PDF supports")
    
    # Vérifier que la leçon existe et appartient au professeur
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Vérifier que le professeur possède le cours de cette leçon
    course = await db.courses.find_one({
        "id": lesson["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized for this lesson")
    
    # Valider le fichier PDF
    if not file.filename.lower().endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")
    
    # Vérifier la taille du fichier (20MB max)
    file_size = 0
    file_content = await file.read()
    file_size = len(file_content)
    
    if file_size > 20 * 1024 * 1024:  # 20MB
        raise HTTPException(status_code=400, detail="File size must be less than 20MB")
    
    if file_size == 0:
        raise HTTPException(status_code=400, detail="File is empty")
    
    # Vérifier qu'il n'y a pas déjà un PDF pour cette leçon
    existing_pdf = await db.pdf_supports.find_one({"lesson_id": lesson_id})
    if existing_pdf:
        raise HTTPException(status_code=400, detail="A PDF support already exists for this lesson. Please update it instead.")
    
    try:
        # Générer un nom de fichier unique
        timestamp = int(time.time())
        file_extension = ".pdf"
        safe_filename = f"{lesson_id}_{timestamp}_{secrets.token_hex(8)}{file_extension}"
        file_path = f"uploads/pdfs/{safe_filename}"
        full_path = Path(ROOT_DIR) / file_path
        
        # Créer le dossier s'il n'existe pas
        full_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Sauvegarder le fichier
        async with aiofiles.open(full_path, 'wb') as f:
            await f.write(file_content)
        
        # Créer l'enregistrement en base
        pdf_support = PDFSupport(
            lesson_id=lesson_id,
            course_id=lesson["course_id"],
            teacher_id=current_user.id,
            original_filename=file.filename,
            display_name=display_name,
            file_path=file_path,
            file_size=file_size
        )
        
        await db.pdf_supports.insert_one(pdf_support.dict())
        
        return {
            "message": "PDF support uploaded successfully",
            "pdf_id": pdf_support.id,
            "display_name": display_name,
            "file_size": file_size,
            "upload_date": pdf_support.upload_date
        }
        
    except Exception as e:
        logger.error(f"Error uploading PDF support: {str(e)}")
        # Nettoyer le fichier en cas d'erreur
        if 'full_path' in locals() and full_path.exists():
            full_path.unlink()
        raise HTTPException(status_code=500, detail="Error uploading PDF support")

@api_router.get("/lessons/{lesson_id}/pdf-support")
async def get_lesson_pdf_support(
    lesson_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer le support PDF d'une leçon"""
    
    # Vérifier que la leçon existe
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Contrôle d'accès selon le rôle
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this lesson")
    else:
        # Étudiant doit être inscrit au cours ET avoir accès à la leçon (freemium)
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": lesson["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        # Vérifier l'accès freemium au chapitre contenant cette leçon
        chapter_id = lesson.get("chapter_id")
        if chapter_id:
            access = await get_student_course_access(current_user.id, lesson["course_id"])
            if chapter_id not in access.accessible_chapters:
                raise HTTPException(status_code=402, detail="Chapter not accessible - payment required")
    
    # Récupérer le PDF support
    pdf_support = await db.pdf_supports.find_one({"lesson_id": lesson_id})
    if not pdf_support:
        return {"has_pdf": False, "pdf_support": None}
    
    # Enrichir avec les informations du professeur
    teacher = await db.users.find_one({"id": pdf_support["teacher_id"]})
    if teacher:
        ensure_user_fields(teacher)
        pdf_support["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
    
    # Nettoyer les données
    if "_id" in pdf_support:
        del pdf_support["_id"]
    
    return {"has_pdf": True, "pdf_support": pdf_support}

@api_router.get("/lessons/{lesson_id}/pdf-support/download")
async def download_pdf_support(
    lesson_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Télécharger le support PDF d'une leçon"""
    
    # Réutiliser la logique de contrôle d'accès
    pdf_response = await get_lesson_pdf_support(lesson_id, current_user)
    
    if not pdf_response["has_pdf"]:
        raise HTTPException(status_code=404, detail="No PDF support found for this lesson")
    
    pdf_support = pdf_response["pdf_support"]
    file_path = Path(ROOT_DIR) / pdf_support["file_path"]
    
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="PDF file not found on server")
    
    # Retourner le fichier pour téléchargement
    def iterfile():
        with open(file_path, mode="rb") as file_like:
            yield from file_like
    
    return StreamingResponse(
        iterfile(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=\"{pdf_support['display_name']}.pdf\"",
            "Content-Length": str(pdf_support["file_size"]),
        }
    )

@api_router.put("/lessons/{lesson_id}/pdf-support")
async def update_pdf_support(
    lesson_id: str,
    file: Optional[UploadFile] = File(None),
    display_name: str = Form(...),
    current_user: UserResponse = Depends(get_current_user)
):
    """Mettre à jour le support PDF d'une leçon (Professeur seulement)"""
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can update PDF supports")
    
    # Vérifier que la leçon existe et appartient au professeur
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    course = await db.courses.find_one({
        "id": lesson["course_id"], 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=403, detail="Not authorized for this lesson")
    
    # Vérifier que le PDF support existe
    existing_pdf = await db.pdf_supports.find_one({"lesson_id": lesson_id})
    if not existing_pdf:
        raise HTTPException(status_code=404, detail="No PDF support found for this lesson")
    
    # Mise à jour des données
    update_data = {
        "display_name": display_name,
        "updated_date": datetime.utcnow()
    }
    
    # Si un nouveau fichier est fourni
    if file:
        # Valider le nouveau fichier
        if not file.filename.lower().endswith('.pdf'):
            raise HTTPException(status_code=400, detail="Only PDF files are allowed")
        
        file_content = await file.read()
        file_size = len(file_content)
        
        if file_size > 20 * 1024 * 1024:  # 20MB
            raise HTTPException(status_code=400, detail="File size must be less than 20MB")
        
        if file_size == 0:
            raise HTTPException(status_code=400, detail="File is empty")
        
        try:
            # Supprimer l'ancien fichier
            old_file_path = Path(ROOT_DIR) / existing_pdf["file_path"]
            if old_file_path.exists():
                old_file_path.unlink()
            
            # Sauvegarder le nouveau fichier
            timestamp = int(time.time())
            safe_filename = f"{lesson_id}_{timestamp}_{secrets.token_hex(8)}.pdf"
            file_path = f"uploads/pdfs/{safe_filename}"
            full_path = Path(ROOT_DIR) / file_path
            
            async with aiofiles.open(full_path, 'wb') as f:
                await f.write(file_content)
            
            # Mettre à jour les données avec le nouveau fichier
            update_data.update({
                "original_filename": file.filename,
                "file_path": file_path,
                "file_size": file_size
            })
            
        except Exception as e:
            logger.error(f"Error updating PDF file: {str(e)}")
            raise HTTPException(status_code=500, detail="Error updating PDF file")
    
    # Mettre à jour en base de données
    await db.pdf_supports.update_one(
        {"lesson_id": lesson_id},
        {"$set": update_data}
    )
    
    return {
        "message": "PDF support updated successfully",
        "display_name": display_name,
        "updated_date": update_data["updated_date"]
    }

@api_router.delete("/lessons/{lesson_id}/pdf-support")
async def delete_pdf_support(
    lesson_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Supprimer le support PDF d'une leçon (Professeur ou Admin)"""
    
    # Vérifier que la leçon existe
    lesson = await db.lessons.find_one({"id": lesson_id})
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    
    # Contrôle d'accès
    if current_user.role == UserRole.ADMIN:
        # Admin peut supprimer n'importe quel PDF
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur peut supprimer uniquement ses propres PDF
        course = await db.courses.find_one({
            "id": lesson["course_id"], 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this lesson")
    else:
        raise HTTPException(status_code=403, detail="Only teachers and admins can delete PDF supports")
    
    # Vérifier que le PDF support existe
    pdf_support = await db.pdf_supports.find_one({"lesson_id": lesson_id})
    if not pdf_support:
        raise HTTPException(status_code=404, detail="No PDF support found for this lesson")
    
    try:
        # Supprimer le fichier physique
        file_path = Path(ROOT_DIR) / pdf_support["file_path"]
        if file_path.exists():
            file_path.unlink()
        
        # Supprimer l'enregistrement en base
        await db.pdf_supports.delete_one({"lesson_id": lesson_id})
        
        return {"message": "PDF support deleted successfully"}
        
    except Exception as e:
        logger.error(f"Error deleting PDF support: {str(e)}")
        raise HTTPException(status_code=500, detail="Error deleting PDF support")

@api_router.get("/courses/{course_id}/pdf-supports")
async def get_course_pdf_supports(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer tous les supports PDF d'un cours organisés par chapitres et leçons"""
    
    # Vérifier que le cours existe
    course = await db.courses.find_one({"id": course_id})
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    
    # Contrôle d'accès selon le rôle
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        if course["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    else:
        # Étudiant doit être inscrit au cours
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": course_id
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Récupérer tous les supports PDF du cours
    pdf_supports = await db.pdf_supports.find({"course_id": course_id}).to_list(1000)
    
    # Récupérer les chapitres et leçons pour organiser les données
    chapters = await db.chapters.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    lessons = await db.lessons.find({"course_id": course_id}).sort("order", 1).to_list(1000)
    
    # Organiser les données par chapitre et leçon
    organized_data = []
    
    for chapter in chapters:
        chapter_lessons = [lesson for lesson in lessons if lesson.get("chapter_id") == chapter["id"]]
        chapter_data = {
            "chapter_id": chapter["id"],
            "chapter_title": chapter["title"],
            "chapter_order": chapter["order"],
            "lessons": []
        }
        
        for lesson in chapter_lessons:
            # Trouver le PDF support pour cette leçon
            lesson_pdf = next((pdf for pdf in pdf_supports if pdf["lesson_id"] == lesson["id"]), None)
            
            lesson_data = {
                "lesson_id": lesson["id"],
                "lesson_title": lesson["title"],
                "lesson_order": lesson.get("order", 0),
                "has_pdf": lesson_pdf is not None,
                "pdf_support": None
            }
            
            if lesson_pdf:
                # Nettoyer les données PDF
                if "_id" in lesson_pdf:
                    del lesson_pdf["_id"]
                
                # Pour les étudiants, vérifier l'accès freemium
                if current_user.role == UserRole.STUDENT:
                    access = await get_student_course_access(current_user.id, course_id)
                    if chapter["id"] not in access.accessible_chapters:
                        # Chapitre non accessible, ne pas montrer le PDF
                        lesson_data["has_pdf"] = False
                        lesson_data["access_required"] = True
                    else:
                        lesson_data["pdf_support"] = lesson_pdf
                else:
                    lesson_data["pdf_support"] = lesson_pdf
            
            chapter_data["lessons"].append(lesson_data)
        
        organized_data.append(chapter_data)
    
    return {
        "course_id": course_id,
        "course_title": course["title"],
        "chapters": organized_data
    }

@api_router.get("/admin/pdf-supports")
async def get_all_pdf_supports(
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer tous les supports PDF pour l'admin"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Récupérer tous les supports PDF
    pdf_supports = await db.pdf_supports.find({}).to_list(1000)
    
    # Enrichir avec les informations de cours, leçons et professeurs
    enriched_supports = []
    
    for pdf_support in pdf_supports:
        if "_id" in pdf_support:
            del pdf_support["_id"]
        
        # Récupérer les informations de la leçon
        lesson = await db.lessons.find_one({"id": pdf_support["lesson_id"]})
        if lesson:
            pdf_support["lesson_title"] = lesson.get("title", "Unknown")
            
            # Récupérer les informations du chapitre
            if lesson.get("chapter_id"):
                chapter = await db.chapters.find_one({"id": lesson["chapter_id"]})
                if chapter:
                    pdf_support["chapter_title"] = chapter.get("title", "Unknown")
        
        # Récupérer les informations du cours
        course = await db.courses.find_one({"id": pdf_support["course_id"]})
        if course:
            pdf_support["course_title"] = course.get("title", "Unknown")
        
        # Récupérer les informations du professeur
        teacher = await db.users.find_one({"id": pdf_support["teacher_id"]})
        if teacher:
            ensure_user_fields(teacher)
            pdf_support["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
            pdf_support["teacher_email"] = teacher.get("email", "Unknown")
        
        enriched_supports.append(pdf_support)
    
    return enriched_supports

# Final Evaluation System Endpoints

# Utility function to check if student completed all chapters
async def check_course_completion(student_id: str, course_id: str) -> bool:
    """Vérifier si l'étudiant a complété tous les chapitres de la formation"""
    # Récupérer tous les chapitres du cours
    chapters = await db.chapters.find({"course_id": course_id}).to_list(1000)
    if not chapters:
        return False
    
    # Récupérer toutes les leçons du cours
    lessons = await db.lessons.find({"course_id": course_id}).to_list(1000)
    if not lessons:
        return False
    
    # Vérifier la progression pour chaque leçon
    for lesson in lessons:
        progress = await db.progress.find_one({
            "student_id": student_id,
            "lesson_id": lesson["id"],
            "watched": True
        })
        if not progress:
            return False
    
    return True

# QCM Evaluation Endpoints

@api_router.post("/courses/{course_id}/qcm-evaluation")
async def create_qcm_evaluation(
    course_id: str,
    evaluation_data: QCMEvaluationCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Créer une évaluation QCM pour un cours (Professeur seulement)"""
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create QCM evaluations")
    
    # Vérifier que le cours existe et appartient au professeur
    course = await db.courses.find_one({
        "id": course_id, 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=404, detail="Course not found or not authorized")
    
    # Vérifier qu'il n'y a pas déjà une évaluation QCM pour ce cours
    existing_evaluation = await db.qcm_evaluations.find_one({
        "course_id": course_id,
        "is_active": True
    })
    if existing_evaluation:
        raise HTTPException(status_code=400, detail="An active QCM evaluation already exists for this course")
    
    try:
        # Calculer le total des points
        total_points = sum(q.points for q in evaluation_data.questions)
        
        # Créer l'évaluation QCM
        qcm_evaluation = QCMEvaluation(
            course_id=course_id,
            teacher_id=current_user.id,
            title=evaluation_data.title,
            description=evaluation_data.description,
            total_points=total_points
        )
        
        await db.qcm_evaluations.insert_one(qcm_evaluation.dict())
        
        # Créer les questions
        for question_data in evaluation_data.questions:
            question = QCMQuestion(
                evaluation_id=qcm_evaluation.id,
                question_text=question_data.question_text,
                options=question_data.options,
                correct_answer=question_data.correct_answer,
                points=question_data.points,
                order=question_data.order
            )
            await db.qcm_questions.insert_one(question.dict())
        
        return {
            "message": "QCM evaluation created successfully",
            "evaluation_id": qcm_evaluation.id,
            "total_questions": len(evaluation_data.questions),
            "total_points": total_points
        }
        
    except Exception as e:
        logger.error(f"Error creating QCM evaluation: {str(e)}")
        raise HTTPException(status_code=500, detail="Error creating QCM evaluation")

@api_router.get("/courses/{course_id}/qcm-evaluation")
async def get_qcm_evaluation(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer l'évaluation QCM d'un cours"""
    
    # Contrôle d'accès selon le rôle
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        course = await db.courses.find_one({
            "id": course_id, 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    else:
        # Étudiant doit être inscrit et avoir complété tous les chapitres
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": course_id
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        # Vérifier la complétion du cours
        if not await check_course_completion(current_user.id, course_id):
            raise HTTPException(status_code=403, detail="Course not completed. Complete all chapters to access final evaluation.")
    
    # Récupérer l'évaluation QCM
    evaluation = await db.qcm_evaluations.find_one({
        "course_id": course_id,
        "is_active": True
    })
    if not evaluation:
        return {"has_evaluation": False, "evaluation": None}
    
    # Récupérer les questions (sans les bonnes réponses pour les étudiants)
    questions = await db.qcm_questions.find({
        "evaluation_id": evaluation["id"]
    }).sort("order", 1).to_list(1000)
    
    # Nettoyer les données
    if "_id" in evaluation:
        del evaluation["_id"]
    
    for question in questions:
        if "_id" in question:
            del question["_id"]
        
        # Pour les étudiants, ne pas révéler la bonne réponse
        if current_user.role == UserRole.STUDENT:
            if "correct_answer" in question:
                del question["correct_answer"]
    
    evaluation["questions"] = questions
    
    # Pour les étudiants, vérifier s'ils ont déjà tenté l'évaluation
    if current_user.role == UserRole.STUDENT:
        attempt = await db.qcm_attempts.find_one({
            "evaluation_id": evaluation["id"],
            "student_id": current_user.id
        })
        evaluation["already_attempted"] = attempt is not None
        if attempt:
            if "_id" in attempt:
                del attempt["_id"]
            evaluation["attempt"] = attempt
    
    return {"has_evaluation": True, "evaluation": evaluation}

@api_router.post("/qcm-evaluations/{evaluation_id}/start")
async def start_qcm_attempt(
    evaluation_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Démarrer une tentative d'évaluation QCM (Étudiant seulement)"""
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can start QCM attempts")
    
    # Vérifier que l'évaluation existe
    evaluation = await db.qcm_evaluations.find_one({
        "id": evaluation_id,
        "is_active": True
    })
    if not evaluation:
        raise HTTPException(status_code=404, detail="QCM evaluation not found")
    
    # Vérifier que l'étudiant est inscrit au cours
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id, 
        "course_id": evaluation["course_id"]
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Vérifier la complétion du cours
    if not await check_course_completion(current_user.id, evaluation["course_id"]):
        raise HTTPException(status_code=403, detail="Course not completed. Complete all chapters to access final evaluation.")
    
    # Vérifier qu'il n'y a pas déjà une tentative
    existing_attempt = await db.qcm_attempts.find_one({
        "evaluation_id": evaluation_id,
        "student_id": current_user.id
    })
    if existing_attempt:
        raise HTTPException(status_code=400, detail="You have already attempted this evaluation")
    
    # Créer une nouvelle tentative
    attempt = QCMAttempt(
        evaluation_id=evaluation_id,
        student_id=current_user.id,
        course_id=evaluation["course_id"],
        time_remaining_seconds=evaluation["time_limit_minutes"] * 60
    )
    
    await db.qcm_attempts.insert_one(attempt.dict())
    
    return {
        "message": "QCM attempt started",
        "attempt_id": attempt.id,
        "time_limit_minutes": evaluation["time_limit_minutes"],
        "time_remaining_seconds": attempt.time_remaining_seconds
    }

@api_router.post("/qcm-attempts/{attempt_id}/submit")
async def submit_qcm_answers(
    attempt_id: str,
    answers_data: QCMAnswerSubmission,
    current_user: UserResponse = Depends(get_current_user)
):
    """Soumettre les réponses d'une évaluation QCM"""
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can submit QCM answers")
    
    # Vérifier que la tentative existe et appartient à l'étudiant
    attempt = await db.qcm_attempts.find_one({
        "id": attempt_id,
        "student_id": current_user.id
    })
    if not attempt:
        raise HTTPException(status_code=404, detail="QCM attempt not found")
    
    if attempt["is_completed"]:
        raise HTTPException(status_code=400, detail="This attempt has already been submitted")
    
    # Vérifier le temps restant
    time_elapsed = (datetime.utcnow() - attempt["started_at"]).total_seconds()
    evaluation = await db.qcm_evaluations.find_one({"id": attempt["evaluation_id"]})
    time_limit_seconds = evaluation["time_limit_minutes"] * 60
    
    if time_elapsed > time_limit_seconds:
        raise HTTPException(status_code=400, detail="Time limit exceeded")
    
    try:
        # Récupérer les questions avec les bonnes réponses
        questions = await db.qcm_questions.find({
            "evaluation_id": attempt["evaluation_id"]
        }).to_list(1000)
        
        # Calculer le score
        total_points = 0
        earned_points = 0
        
        for question in questions:
            total_points += question["points"]
            question_id = question["id"]
            
            if question_id in answers_data.answers:
                student_answer = answers_data.answers[question_id]
                if student_answer == question["correct_answer"]:
                    earned_points += question["points"]
        
        # Calculer la note sur 20
        score = int((earned_points / total_points) * 20) if total_points > 0 else 0
        is_passed = score >= evaluation["passing_score"]
        
        # Mettre à jour la tentative
        await db.qcm_attempts.update_one(
            {"id": attempt_id},
            {"$set": {
                "answers": answers_data.answers,
                "score": score,
                "is_passed": is_passed,
                "is_completed": True,
                "submitted_at": datetime.utcnow()
            }}
        )
        
        # Mettre à jour le statut d'évaluation finale
        await update_final_evaluation_status(
            current_user.id, 
            attempt["course_id"], 
            qcm_score=score, 
            qcm_passed=is_passed
        )
        
        return {
            "message": "QCM submitted successfully",
            "score": score,
            "total_points": 20,
            "is_passed": is_passed,
            "passing_score": evaluation["passing_score"],
            "earned_points": earned_points,
            "total_questions": len(questions)
        }
        
    except Exception as e:
        logger.error(f"Error submitting QCM answers: {str(e)}")
        raise HTTPException(status_code=500, detail="Error submitting QCM answers")

# Practical Exercise Endpoints

@api_router.post("/courses/{course_id}/practical-exercise")
async def create_practical_exercise(
    course_id: str,
    title: str = Form(...),
    description: str = Form(""),
    instructions: str = Form(""),
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_user)
):
    """Créer un exercice pratique pour un cours (Professeur seulement)"""
    if current_user.role != UserRole.TEACHER:
        raise HTTPException(status_code=403, detail="Only teachers can create practical exercises")
    
    # Vérifier que le cours existe et appartient au professeur
    course = await db.courses.find_one({
        "id": course_id, 
        "teacher_id": current_user.id
    })
    if not course:
        raise HTTPException(status_code=404, detail="Course not found or not authorized")
    
    # Vérifier qu'il n'y a pas déjà un exercice pratique pour ce cours
    existing_exercise = await db.practical_exercises.find_one({
        "course_id": course_id,
        "is_active": True
    })
    if existing_exercise:
        raise HTTPException(status_code=400, detail="An active practical exercise already exists for this course")
    
    # Valider le fichier
    if not file.filename.lower().endswith(('.pdf', '.doc', '.docx')):
        raise HTTPException(status_code=400, detail="Only PDF, DOC, and DOCX files are allowed")
    
    # Vérifier la taille du fichier (20MB max)
    file_content = await file.read()
    file_size = len(file_content)
    
    if file_size > 20 * 1024 * 1024:  # 20MB
        raise HTTPException(status_code=400, detail="File size must be less than 20MB")
    
    if file_size == 0:
        raise HTTPException(status_code=400, detail="File is empty")
    
    try:
        # Générer un nom de fichier unique
        timestamp = int(time.time())
        file_extension = Path(file.filename).suffix
        safe_filename = f"{course_id}_exercise_{timestamp}_{secrets.token_hex(8)}{file_extension}"
        file_path = f"uploads/evaluations/exercises/{safe_filename}"
        full_path = Path(ROOT_DIR) / file_path
        
        # Créer le dossier s'il n'existe pas
        full_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Sauvegarder le fichier
        async with aiofiles.open(full_path, 'wb') as f:
            await f.write(file_content)
        
        # Créer l'exercice pratique
        exercise = PracticalExercise(
            course_id=course_id,
            teacher_id=current_user.id,
            title=title,
            description=description,
            instructions=instructions,
            exercise_file_path=file_path,
            exercise_filename=file.filename
        )
        
        await db.practical_exercises.insert_one(exercise.dict())
        
        return {
            "message": "Practical exercise created successfully",
            "exercise_id": exercise.id,
            "filename": file.filename,
            "file_size": file_size
        }
        
    except Exception as e:
        logger.error(f"Error creating practical exercise: {str(e)}")
        # Nettoyer le fichier en cas d'erreur
        if 'full_path' in locals() and full_path.exists():
            full_path.unlink()
        raise HTTPException(status_code=500, detail="Error creating practical exercise")

async def update_final_evaluation_status(student_id: str, course_id: str, qcm_score=None, qcm_passed=None, exercise_score=None, exercise_passed=None):
    """Mettre à jour le statut d'évaluation finale d'un étudiant"""
    
    # Récupérer ou créer le statut d'évaluation
    status = await db.final_evaluation_status.find_one({
        "student_id": student_id,
        "course_id": course_id
    })
    
    update_data = {"updated_at": datetime.utcnow()}
    
    if qcm_score is not None:
        update_data["qcm_completed"] = True
        update_data["qcm_score"] = qcm_score
        update_data["qcm_passed"] = qcm_passed
    
    if exercise_score is not None:
        update_data["exercise_submitted"] = True
        update_data["exercise_score"] = exercise_score
        update_data["exercise_passed"] = exercise_passed
    
    if status:
        # Mettre à jour le statut existant
        await db.final_evaluation_status.update_one(
            {"student_id": student_id, "course_id": course_id},
            {"$set": update_data}
        )
        
        # Récupérer les données mises à jour
        updated_status = await db.final_evaluation_status.find_one({
            "student_id": student_id,
            "course_id": course_id
        })
    else:
        # Créer un nouveau statut
        new_status = FinalEvaluationStatus(
            student_id=student_id,
            course_id=course_id,
            **update_data
        )
        await db.final_evaluation_status.insert_one(new_status.dict())
        updated_status = new_status.dict()
    
    # Calculer la moyenne finale si les deux évaluations sont complétées
    if updated_status["qcm_completed"] and updated_status["exercise_submitted"]:
        qcm_score = updated_status["qcm_score"] or 0
        exercise_score = updated_status["exercise_score"] or 0
        final_average = (qcm_score + exercise_score) / 2
        
        # Vérifier si le cours est validé (moyenne >= 10 ET chaque évaluation >= 10)
        course_validated = (
            final_average >= 10 and 
            updated_status["qcm_passed"] and 
            updated_status["exercise_passed"]
        )
        
        await db.final_evaluation_status.update_one(
            {"student_id": student_id, "course_id": course_id},
            {"$set": {
                "final_average": final_average,
                "course_validated": course_validated,
                "completed_at": datetime.utcnow() if course_validated else None
            }}
        )

@api_router.get("/courses/{course_id}/practical-exercise")
async def get_practical_exercise(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer l'exercice pratique d'un cours"""
    
    # Contrôle d'accès selon le rôle
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        course = await db.courses.find_one({
            "id": course_id, 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    else:
        # Étudiant doit être inscrit et avoir complété tous les chapitres
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": course_id
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        # Vérifier la complétion du cours
        if not await check_course_completion(current_user.id, course_id):
            raise HTTPException(status_code=403, detail="Course not completed. Complete all chapters to access final evaluation.")
    
    # Récupérer l'exercice pratique
    exercise = await db.practical_exercises.find_one({
        "course_id": course_id,
        "is_active": True
    })
    if not exercise:
        return {"has_exercise": False, "exercise": None}
    
    # Nettoyer les données
    if "_id" in exercise:
        del exercise["_id"]
    
    # Pour les étudiants, vérifier s'ils ont déjà soumis
    if current_user.role == UserRole.STUDENT:
        submission = await db.exercise_submissions.find_one({
            "exercise_id": exercise["id"],
            "student_id": current_user.id
        })
        exercise["already_submitted"] = submission is not None
        if submission:
            if "_id" in submission:
                del submission["_id"]
            exercise["submission"] = submission
    
    return {"has_exercise": True, "exercise": exercise}

@api_router.get("/practical-exercises/{exercise_id}/download")
async def download_exercise_file(
    exercise_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Télécharger l'énoncé d'un exercice pratique"""
    
    # Vérifier que l'exercice existe
    exercise = await db.practical_exercises.find_one({
        "id": exercise_id,
        "is_active": True
    })
    if not exercise:
        raise HTTPException(status_code=404, detail="Practical exercise not found")
    
    # Contrôle d'accès
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        if exercise["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized for this exercise")
    else:
        # Étudiant doit être inscrit et avoir complété le cours
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id, 
            "course_id": exercise["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
        if not await check_course_completion(current_user.id, exercise["course_id"]):
            raise HTTPException(status_code=403, detail="Course not completed")
    
    # Vérifier que le fichier existe
    file_path = Path(ROOT_DIR) / exercise["exercise_file_path"]
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Exercise file not found on server")
    
    # Retourner le fichier pour téléchargement
    def iterfile():
        with open(file_path, mode="rb") as file_like:
            yield from file_like
    
    return StreamingResponse(
        iterfile(),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename=\"{exercise['exercise_filename']}\"",
        }
    )

@api_router.post("/practical-exercises/{exercise_id}/submit")
async def submit_exercise(
    exercise_id: str,
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_user)
):
    """Soumettre un exercice pratique (Étudiant seulement)"""
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can submit exercises")
    
    # Vérifier que l'exercice existe
    exercise = await db.practical_exercises.find_one({
        "id": exercise_id,
        "is_active": True
    })
    if not exercise:
        raise HTTPException(status_code=404, detail="Practical exercise not found")
    
    # Vérifier que l'étudiant est inscrit au cours
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id, 
        "course_id": exercise["course_id"]
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Vérifier la complétion du cours
    if not await check_course_completion(current_user.id, exercise["course_id"]):
        raise HTTPException(status_code=403, detail="Course not completed")
    
    # Vérifier qu'il n'y a pas déjà une soumission
    existing_submission = await db.exercise_submissions.find_one({
        "exercise_id": exercise_id,
        "student_id": current_user.id
    })
    if existing_submission:
        raise HTTPException(status_code=400, detail="You have already submitted this exercise")
    
    # Valider le fichier (PDF seulement)
    if not file.filename.lower().endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed for submissions")
    
    # Vérifier la taille du fichier (20MB max)
    file_content = await file.read()
    file_size = len(file_content)
    
    if file_size > 20 * 1024 * 1024:  # 20MB
        raise HTTPException(status_code=400, detail="File size must be less than 20MB")
    
    if file_size == 0:
        raise HTTPException(status_code=400, detail="File is empty")
    
    try:
        # Générer un nom de fichier unique
        timestamp = int(time.time())
        safe_filename = f"{exercise_id}_{current_user.id}_{timestamp}_{secrets.token_hex(8)}.pdf"
        file_path = f"uploads/evaluations/submissions/{safe_filename}"
        full_path = Path(ROOT_DIR) / file_path
        
        # Créer le dossier s'il n'existe pas
        full_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Sauvegarder le fichier
        async with aiofiles.open(full_path, 'wb') as f:
            await f.write(file_content)
        
        # Créer la soumission
        submission = ExerciseSubmission(
            exercise_id=exercise_id,
            student_id=current_user.id,
            course_id=exercise["course_id"],
            submission_file_path=file_path,
            submission_filename=file.filename
        )
        
        await db.exercise_submissions.insert_one(submission.dict())
        
        # Mettre à jour le statut d'évaluation finale
        await update_final_evaluation_status(
            current_user.id, 
            exercise["course_id"], 
            exercise_score=None,  # Pas encore corrigé
            exercise_passed=None
        )
        
        return {
            "message": "Exercise submitted successfully",
            "submission_id": submission.id,
            "submitted_at": submission.submitted_at,
            "filename": file.filename,
            "file_size": file_size
        }
        
    except Exception as e:
        logger.error(f"Error submitting exercise: {str(e)}")
        # Nettoyer le fichier en cas d'erreur
        if 'full_path' in locals() and full_path.exists():
            full_path.unlink()
        raise HTTPException(status_code=500, detail="Error submitting exercise")

@api_router.get("/courses/{course_id}/exercise-submissions")
async def get_exercise_submissions(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les soumissions d'exercices pour un cours (Professeur/Admin seulement)"""
    
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        course = await db.courses.find_one({
            "id": course_id, 
            "teacher_id": current_user.id
        })
        if not course:
            raise HTTPException(status_code=403, detail="Not authorized for this course")
    else:
        raise HTTPException(status_code=403, detail="Only teachers and admins can view exercise submissions")
    
    # Récupérer les soumissions
    submissions = await db.exercise_submissions.find({
        "course_id": course_id
    }).to_list(1000)
    
    # Enrichir avec les informations des étudiants
    enriched_submissions = []
    for submission in submissions:
        if "_id" in submission:
            del submission["_id"]
        
        # Récupérer les informations de l'étudiant
        student = await db.users.find_one({"id": submission["student_id"]})
        if student:
            ensure_user_fields(student)
            submission["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
            submission["student_email"] = student.get('email', '')
        
        # Récupérer les informations de l'exercice
        exercise = await db.practical_exercises.find_one({"id": submission["exercise_id"]})
        if exercise:
            submission["exercise_title"] = exercise.get("title", "Unknown")
        
        enriched_submissions.append(submission)
    
    return enriched_submissions

@api_router.get("/final-evaluation-status/{course_id}")
async def get_final_evaluation_status(
    course_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer le statut d'évaluation finale d'un étudiant pour un cours"""
    
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can check their evaluation status")
    
    # Vérifier que l'étudiant est inscrit au cours
    enrollment = await db.enrollments.find_one({
        "student_id": current_user.id, 
        "course_id": course_id
    })
    if not enrollment:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    # Récupérer le statut d'évaluation
    status = await db.final_evaluation_status.find_one({
        "student_id": current_user.id,
        "course_id": course_id
    })
    
    if not status:
        # Créer un statut vide si il n'existe pas
        status = FinalEvaluationStatus(
            student_id=current_user.id,
            course_id=course_id
        )
        await db.final_evaluation_status.insert_one(status.dict())
        status = status.dict()
    
    # Nettoyer les données
    if "_id" in status:
        del status["_id"]
    
    # Vérifier si le cours est complété
    course_completed = await check_course_completion(current_user.id, course_id)
    status["course_completed"] = course_completed
    
    return status

@api_router.post("/exercise-submissions/{submission_id}/grade")
async def grade_exercise_submission(
    submission_id: str,
    score: int = Form(...),
    feedback: str = Form(""),
    corrected_file: Optional[UploadFile] = File(None),
    current_user: UserResponse = Depends(get_current_user)
):
    """Corriger et noter une soumission d'exercice (Professeur/Admin seulement)"""
    
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can grade exercises")
    
    # Vérifier que la soumission existe
    submission = await db.exercise_submissions.find_one({"id": submission_id})
    if not submission:
        raise HTTPException(status_code=404, detail="Exercise submission not found")
    
    # Vérifier l'autorisation pour les professeurs
    if current_user.role == UserRole.TEACHER:
        exercise = await db.practical_exercises.find_one({"id": submission["exercise_id"]})
        if not exercise or exercise["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to grade this submission")
    
    # Valider la note
    if score < 0 or score > 20:
        raise HTTPException(status_code=400, detail="Score must be between 0 and 20")
    
    try:
        update_data = {
            "score": score,
            "feedback": feedback,
            "is_passed": score >= 10,  # Seuil de validation à 10/20
            "corrected_at": datetime.utcnow(),
            "corrected_by": current_user.id
        }
        
        # Si un fichier corrigé est fourni
        corrected_file_path = None
        if corrected_file and corrected_file.filename:
            # Valider le fichier corrigé
            if not corrected_file.filename.lower().endswith(('.pdf', '.doc', '.docx')):
                raise HTTPException(status_code=400, detail="Corrected file must be PDF, DOC, or DOCX")
            
            file_content = await corrected_file.read()
            file_size = len(file_content)
            
            if file_size > 20 * 1024 * 1024:  # 20MB
                raise HTTPException(status_code=400, detail="Corrected file size must be less than 20MB")
            
            if file_size > 0:
                # Générer un nom de fichier unique pour la correction
                timestamp = int(time.time())
                file_extension = Path(corrected_file.filename).suffix
                safe_filename = f"corrected_{submission_id}_{timestamp}_{secrets.token_hex(8)}{file_extension}"
                corrected_file_path = f"uploads/evaluations/submissions/{safe_filename}"
                full_path = Path(ROOT_DIR) / corrected_file_path
                
                # Sauvegarder le fichier corrigé
                async with aiofiles.open(full_path, 'wb') as f:
                    await f.write(file_content)
                
                update_data["corrected_file_path"] = corrected_file_path
                update_data["corrected_filename"] = corrected_file.filename
        
        # Mettre à jour la soumission
        await db.exercise_submissions.update_one(
            {"id": submission_id},
            {"$set": update_data}
        )
        
        # Mettre à jour le statut d'évaluation finale
        await update_final_evaluation_status(
            submission["student_id"], 
            submission["course_id"], 
            exercise_score=score,
            exercise_passed=score >= 10
        )
        
        return {
            "message": "Exercise graded successfully",
            "score": score,
            "is_passed": score >= 10,
            "feedback": feedback,
            "has_corrected_file": corrected_file_path is not None
        }
        
    except Exception as e:
        logger.error(f"Error grading exercise submission: {str(e)}")
        # Nettoyer le fichier en cas d'erreur
        if corrected_file_path and 'full_path' in locals() and full_path.exists():
            full_path.unlink()
        raise HTTPException(status_code=500, detail="Error grading exercise submission")

@api_router.get("/exercise-submissions/{submission_id}/download")
async def download_submission_file(
    submission_id: str,
    file_type: str = "submission",  # "submission" ou "corrected"
    current_user: UserResponse = Depends(get_current_user)
):
    """Télécharger un fichier de soumission d'exercice"""
    
    # Vérifier que la soumission existe
    submission = await db.exercise_submissions.find_one({"id": submission_id})
    if not submission:
        raise HTTPException(status_code=404, detail="Exercise submission not found")
    
    # Contrôle d'accès
    if current_user.role == UserRole.ADMIN:
        # Admin a accès à tout
        pass
    elif current_user.role == UserRole.TEACHER:
        # Professeur doit être propriétaire du cours
        exercise = await db.practical_exercises.find_one({"id": submission["exercise_id"]})
        if not exercise or exercise["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to access this submission")
    elif current_user.role == UserRole.STUDENT:
        # Étudiant ne peut télécharger que ses propres soumissions et corrections
        if submission["student_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to access this submission")
    else:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Déterminer le fichier à télécharger
    if file_type == "corrected":
        if not submission.get("corrected_file_path"):
            raise HTTPException(status_code=404, detail="No corrected file available")
        file_path = Path(ROOT_DIR) / submission["corrected_file_path"]
        filename = submission.get("corrected_filename", "corrected_exercise.pdf")
    else:
        file_path = Path(ROOT_DIR) / submission["submission_file_path"]
        filename = submission["submission_filename"]
    
    # Vérifier que le fichier existe
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on server")
    
    # Retourner le fichier pour téléchargement
    def iterfile():
        with open(file_path, mode="rb") as file_like:
            yield from file_like
    
    return StreamingResponse(
        iterfile(),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename=\"{filename}\"",
        }
    )

@api_router.get("/admin/final-evaluations")
async def get_all_final_evaluations(
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer tous les statuts d'évaluation finale (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    # Récupérer tous les statuts d'évaluation finale
    evaluations = await db.final_evaluation_status.find({}).to_list(1000)
    
    # Enrichir avec les informations de cours et d'étudiants
    enriched_evaluations = []
    
    for evaluation in evaluations:
        if "_id" in evaluation:
            del evaluation["_id"]
        
        # Récupérer les informations de l'étudiant
        student = await db.users.find_one({"id": evaluation["student_id"]})
        if student:
            ensure_user_fields(student)
            evaluation["student_name"] = f"{student.get('first_name', '')} {student.get('name', '')}".strip()
            evaluation["student_email"] = student.get('email', '')
        
        # Récupérer les informations du cours
        course = await db.courses.find_one({"id": evaluation["course_id"]})
        if course:
            evaluation["course_title"] = course.get('title', 'Unknown')
            
            # Récupérer les informations du professeur
            teacher = await db.users.find_one({"id": course["teacher_id"]})
            if teacher:
                ensure_user_fields(teacher)
                evaluation["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
        
        enriched_evaluations.append(evaluation)
    
    return enriched_evaluations

# Endpoints complémentaires pour la gestion des évaluations

@api_router.put("/qcm-evaluations/{evaluation_id}")
async def update_qcm_evaluation(
    evaluation_id: str,
    evaluation_data: QCMEvaluationCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Modifier une évaluation QCM (Professeur/Admin seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can update QCM evaluations")
    
    # Vérifier que l'évaluation existe
    evaluation = await db.qcm_evaluations.find_one({"id": evaluation_id})
    if not evaluation:
        raise HTTPException(status_code=404, detail="QCM evaluation not found")
    
    # Vérifier l'autorisation pour les professeurs
    if current_user.role == UserRole.TEACHER and evaluation["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this evaluation")
    
    # Vérifier qu'il n'y a pas de tentatives déjà effectuées
    attempts = await db.qcm_attempts.find({"evaluation_id": evaluation_id}).to_list(10)
    if attempts:
        raise HTTPException(status_code=400, detail="Cannot modify evaluation with existing attempts")
    
    try:
        # Calculer le total des points
        total_points = sum(q.points for q in evaluation_data.questions)
        
        # Mettre à jour l'évaluation
        await db.qcm_evaluations.update_one(
            {"id": evaluation_id},
            {"$set": {
                "title": evaluation_data.title,
                "description": evaluation_data.description,
                "total_points": total_points,
                "updated_at": datetime.utcnow()
            }}
        )
        
        # Supprimer les anciennes questions
        await db.qcm_questions.delete_many({"evaluation_id": evaluation_id})
        
        # Créer les nouvelles questions
        for question_data in evaluation_data.questions:
            question = QCMQuestion(
                evaluation_id=evaluation_id,
                question_text=question_data.question_text,
                options=question_data.options,
                correct_answer=question_data.correct_answer,
                points=question_data.points,
                order=question_data.order
            )
            await db.qcm_questions.insert_one(question.dict())
        
        return {
            "message": "QCM evaluation updated successfully",
            "evaluation_id": evaluation_id,
            "total_questions": len(evaluation_data.questions),
            "total_points": total_points
        }
        
    except Exception as e:
        logger.error(f"Error updating QCM evaluation: {str(e)}")
        raise HTTPException(status_code=500, detail="Error updating QCM evaluation")

@api_router.delete("/qcm-evaluations/{evaluation_id}")
async def delete_qcm_evaluation(
    evaluation_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Supprimer une évaluation QCM (Professeur/Admin seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can delete QCM evaluations")
    
    # Vérifier que l'évaluation existe
    evaluation = await db.qcm_evaluations.find_one({"id": evaluation_id})
    if not evaluation:
        raise HTTPException(status_code=404, detail="QCM evaluation not found")
    
    # Vérifier l'autorisation pour les professeurs
    if current_user.role == UserRole.TEACHER and evaluation["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this evaluation")
    
    try:
        # Supprimer les tentatives associées
        await db.qcm_attempts.delete_many({"evaluation_id": evaluation_id})
        
        # Supprimer les questions
        await db.qcm_questions.delete_many({"evaluation_id": evaluation_id})
        
        # Supprimer l'évaluation
        await db.qcm_evaluations.delete_one({"id": evaluation_id})
        
        # Mettre à jour les statuts d'évaluation finale pour réinitialiser les scores QCM
        await db.final_evaluation_status.update_many(
            {"course_id": evaluation["course_id"]},
            {"$set": {
                "qcm_completed": False,
                "qcm_score": None,
                "qcm_passed": False,
                "updated_at": datetime.utcnow()
            }}
        )
        
        return {"message": "QCM evaluation deleted successfully"}
        
    except Exception as e:
        logger.error(f"Error deleting QCM evaluation: {str(e)}")
        raise HTTPException(status_code=500, detail="Error deleting QCM evaluation")

@api_router.put("/practical-exercises/{exercise_id}")
async def update_practical_exercise(
    exercise_id: str,
    title: str = Form(...),
    description: str = Form(""),
    instructions: str = Form(""),
    file: Optional[UploadFile] = File(None),
    current_user: UserResponse = Depends(get_current_user)
):
    """Modifier un exercice pratique (Professeur/Admin seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can update practical exercises")
    
    # Vérifier que l'exercice existe
    exercise = await db.practical_exercises.find_one({"id": exercise_id})
    if not exercise:
        raise HTTPException(status_code=404, detail="Practical exercise not found")
    
    # Vérifier l'autorisation pour les professeurs
    if current_user.role == UserRole.TEACHER and exercise["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this exercise")
    
    # Vérifier qu'il n'y a pas de soumissions déjà effectuées
    submissions = await db.exercise_submissions.find({"exercise_id": exercise_id}).to_list(10)
    if submissions:
        raise HTTPException(status_code=400, detail="Cannot modify exercise with existing submissions")
    
    try:
        update_data = {
            "title": title,
            "description": description,
            "instructions": instructions,
            "updated_at": datetime.utcnow()
        }
        
        # Si un nouveau fichier est fourni, traiter l'upload
        if file and file.filename:
            # Valider le fichier
            if not file.filename.lower().endswith(('.pdf', '.doc', '.docx')):
                raise HTTPException(status_code=400, detail="Only PDF, DOC, and DOCX files are allowed")
            
            file_content = await file.read()
            file_size = len(file_content)
            
            if file_size > 20 * 1024 * 1024:  # 20MB
                raise HTTPException(status_code=400, detail="File size must be less than 20MB")
            
            if file_size > 0:
                # Supprimer l'ancien fichier s'il existe
                old_file_path = Path(ROOT_DIR) / exercise["exercise_file_path"]
                if old_file_path.exists():
                    old_file_path.unlink()
                
                # Générer un nom de fichier unique
                timestamp = int(time.time())
                file_extension = Path(file.filename).suffix
                safe_filename = f"{exercise['course_id']}_exercise_{timestamp}_{secrets.token_hex(8)}{file_extension}"
                file_path = f"uploads/evaluations/exercises/{safe_filename}"
                full_path = Path(ROOT_DIR) / file_path
                
                # Sauvegarder le nouveau fichier
                async with aiofiles.open(full_path, 'wb') as f:
                    await f.write(file_content)
                
                update_data["exercise_file_path"] = file_path
                update_data["exercise_filename"] = file.filename
        
        # Mettre à jour l'exercice
        await db.practical_exercises.update_one(
            {"id": exercise_id},
            {"$set": update_data}
        )
        
        return {
            "message": "Practical exercise updated successfully",
            "exercise_id": exercise_id,
            "title": title
        }
        
    except Exception as e:
        logger.error(f"Error updating practical exercise: {str(e)}")
        raise HTTPException(status_code=500, detail="Error updating practical exercise")

@api_router.delete("/practical-exercises/{exercise_id}")
async def delete_practical_exercise(
    exercise_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Supprimer un exercice pratique (Professeur/Admin seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can delete practical exercises")
    
    # Vérifier que l'exercice existe
    exercise = await db.practical_exercises.find_one({"id": exercise_id})
    if not exercise:
        raise HTTPException(status_code=404, detail="Practical exercise not found")
    
    # Vérifier l'autorisation pour les professeurs
    if current_user.role == UserRole.TEACHER and exercise["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this exercise")
    
    try:
        # Récupérer toutes les soumissions pour nettoyer les fichiers
        submissions = await db.exercise_submissions.find({"exercise_id": exercise_id}).to_list(1000)
        
        for submission in submissions:
            # Supprimer le fichier de soumission
            if submission.get("submission_file_path"):
                submission_path = Path(ROOT_DIR) / submission["submission_file_path"]
                if submission_path.exists():
                    submission_path.unlink()
            
            # Supprimer le fichier corrigé s'il existe
            if submission.get("corrected_file_path"):
                corrected_path = Path(ROOT_DIR) / submission["corrected_file_path"]
                if corrected_path.exists():
                    corrected_path.unlink()
        
        # Supprimer les soumissions
        await db.exercise_submissions.delete_many({"exercise_id": exercise_id})
        
        # Supprimer le fichier d'énoncé
        exercise_file_path = Path(ROOT_DIR) / exercise["exercise_file_path"]
        if exercise_file_path.exists():
            exercise_file_path.unlink()
        
        # Supprimer l'exercice
        await db.practical_exercises.delete_one({"id": exercise_id})
        
        # Mettre à jour les statuts d'évaluation finale pour réinitialiser les scores d'exercice
        await db.final_evaluation_status.update_many(
            {"course_id": exercise["course_id"]},
            {"$set": {
                "exercise_submitted": False,
                "exercise_score": None,
                "exercise_passed": False,
                "updated_at": datetime.utcnow()
            }}
        )
        
        return {"message": "Practical exercise deleted successfully"}
        
    except Exception as e:
        logger.error(f"Error deleting practical exercise: {str(e)}")
        raise HTTPException(status_code=500, detail="Error deleting practical exercise")

@api_router.get("/qcm-attempts/{attempt_id}/results")
async def get_qcm_attempt_results(
    attempt_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les résultats détaillés d'une tentative QCM"""
    
    # Vérifier que la tentative existe
    attempt = await db.qcm_attempts.find_one({"id": attempt_id})
    if not attempt:
        raise HTTPException(status_code=404, detail="QCM attempt not found")
    
    # Contrôle d'accès
    if current_user.role == UserRole.ADMIN:
        pass  # Admin a accès à tout
    elif current_user.role == UserRole.TEACHER:
        # Vérifier que le professeur est propriétaire du cours
        evaluation = await db.qcm_evaluations.find_one({"id": attempt["evaluation_id"]})
        if not evaluation or evaluation["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to view this attempt")
    elif current_user.role == UserRole.STUDENT:
        # L'étudiant ne peut voir que ses propres résultats
        if attempt["student_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to view this attempt")
    else:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Vérifier que la tentative est terminée
    if not attempt["is_completed"]:
        raise HTTPException(status_code=400, detail="Attempt is not completed yet")
    
    # Récupérer l'évaluation et les questions
    evaluation = await db.qcm_evaluations.find_one({"id": attempt["evaluation_id"]})
    questions = await db.qcm_questions.find({
        "evaluation_id": attempt["evaluation_id"]
    }).sort("order", 1).to_list(1000)
    
    # Nettoyer les données
    if "_id" in attempt:
        del attempt["_id"]
    if "_id" in evaluation:
        del evaluation["_id"]
    
    for question in questions:
        if "_id" in question:
            del question["_id"]
    
    # Calculer les résultats détaillés
    detailed_results = []
    for question in questions:
        question_id = question["id"]
        student_answer = attempt["answers"].get(question_id)
        is_correct = student_answer == question["correct_answer"]
        
        detailed_results.append({
            "question_id": question_id,
            "question_text": question["question_text"],
            "options": question["options"],
            "correct_answer": question["correct_answer"],
            "student_answer": student_answer,
            "is_correct": is_correct,
            "points": question["points"] if is_correct else 0,
            "max_points": question["points"]
        })
    
    return {
        "attempt": attempt,
        "evaluation": evaluation,
        "detailed_results": detailed_results,
        "summary": {
            "total_questions": len(questions),
            "correct_answers": sum(1 for r in detailed_results if r["is_correct"]),
            "score": attempt["score"],
            "is_passed": attempt["is_passed"]
        }
    }

@api_router.get("/admin/evaluation-statistics")
async def get_evaluation_statistics(
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les statistiques globales des évaluations (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        # Statistiques QCM
        total_qcm_evaluations = await db.qcm_evaluations.count_documents({"is_active": True})
        total_qcm_attempts = await db.qcm_attempts.count_documents({})
        completed_qcm_attempts = await db.qcm_attempts.count_documents({"is_completed": True})
        passed_qcm_attempts = await db.qcm_attempts.count_documents({"is_passed": True})
        
        # Statistiques exercices pratiques
        total_practical_exercises = await db.practical_exercises.count_documents({"is_active": True})
        total_exercise_submissions = await db.exercise_submissions.count_documents({})
        graded_submissions = await db.exercise_submissions.count_documents({"score": {"$ne": None}})
        passed_submissions = await db.exercise_submissions.count_documents({"is_passed": True})
        
        # Statistiques statuts d'évaluation finale
        total_evaluation_status = await db.final_evaluation_status.count_documents({})
        completed_courses = await db.final_evaluation_status.count_documents({"course_validated": True})
        
        # Calcul des moyennes de scores
        qcm_scores = await db.qcm_attempts.find(
            {"is_completed": True, "score": {"$ne": None}},
            {"score": 1}
        ).to_list(10000)
        
        exercise_scores = await db.exercise_submissions.find(
            {"score": {"$ne": None}},
            {"score": 1}
        ).to_list(10000)
        
        avg_qcm_score = sum(attempt["score"] for attempt in qcm_scores) / len(qcm_scores) if qcm_scores else 0
        avg_exercise_score = sum(submission["score"] for submission in exercise_scores) / len(exercise_scores) if exercise_scores else 0
        
        return {
            "qcm_statistics": {
                "total_evaluations": total_qcm_evaluations,
                "total_attempts": total_qcm_attempts,
                "completed_attempts": completed_qcm_attempts,
                "passed_attempts": passed_qcm_attempts,
                "success_rate": (passed_qcm_attempts / completed_qcm_attempts * 100) if completed_qcm_attempts > 0 else 0,
                "average_score": round(avg_qcm_score, 2)
            },
            "practical_statistics": {
                "total_exercises": total_practical_exercises,
                "total_submissions": total_exercise_submissions,
                "graded_submissions": graded_submissions,
                "passed_submissions": passed_submissions,
                "success_rate": (passed_submissions / graded_submissions * 100) if graded_submissions > 0 else 0,
                "average_score": round(avg_exercise_score, 2)
            },
            "final_evaluation_statistics": {
                "students_with_evaluations": total_evaluation_status,
                "completed_courses": completed_courses,
                "completion_rate": (completed_courses / total_evaluation_status * 100) if total_evaluation_status > 0 else 0
            }
        }
        
    except Exception as e:
        logger.error(f"Error getting evaluation statistics: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving evaluation statistics")

# ============================================================================
# LIVE INTERACTIVE SYSTEM ENDPOINTS
# ============================================================================

# Utilitaires pour le système de live
def generate_jitsi_room_name(course_id: str, teacher_id: str) -> str:
    """Génère un nom de salle Jitsi unique"""
    timestamp = int(time.time())
    return f"PerfectTraining_{course_id}_{teacher_id}_{timestamp}"

def generate_jitsi_password() -> str:
    """Génère un mot de passe Jitsi sécurisé"""
    return ''.join(secrets.choice(string.ascii_letters + string.digits) for _ in range(8))

async def send_live_notification(session_id: str, notification_type: str, message: str):
    """Envoie des notifications pour les événements de live"""
    try:
        session = await db.live_sessions.find_one({"id": session_id})
        if not session:
            return
        
        # Récupérer tous les étudiants inscrits au cours
        enrollments = await db.enrollments.find({"course_id": session["course_id"]}).to_list(1000)
        
        for enrollment in enrollments:
            notification = Notification(
                user_id=enrollment["student_id"],
                type=notification_type,
                title=f"🔴 Live: {session['title']}",
                message=message,
                related_id=session_id,
                redirect_url=f"/live/{session_id}"
            )
            await db.notifications.insert_one(notification.dict())
        
        logger.info(f"Live notifications sent for session {session_id}")
    except Exception as e:
        logger.error(f"Error sending live notifications: {str(e)}")

# Endpoints de gestion des sessions live

@api_router.post("/live-sessions")
async def create_live_session(
    session_data: LiveSessionCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Créer une nouvelle session live (Professeur seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers can create live sessions")
    
    # Vérifier que le professeur est propriétaire du cours ou admin
    if current_user.role == UserRole.TEACHER:
        course = await db.courses.find_one({"id": session_data.course_id})
        if not course or course["teacher_id"] != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to create live session for this course")
    
    try:
        # Générer les informations Jitsi
        jitsi_room_name = generate_jitsi_room_name(session_data.course_id, current_user.id)
        jitsi_password = generate_jitsi_password()
        
        # Créer la session
        live_session = LiveSession(
            course_id=session_data.course_id,
            teacher_id=current_user.id,
            title=session_data.title,
            description=session_data.description,
            scheduled_start=session_data.scheduled_start,
            scheduled_end=session_data.scheduled_end,
            max_participants=session_data.max_participants,
            enable_chat=session_data.enable_chat,
            enable_reactions=session_data.enable_reactions,
            enable_polls=session_data.enable_polls,
            enable_qa=session_data.enable_qa,
            enable_screen_share=session_data.enable_screen_share,
            enable_recording=session_data.enable_recording,
            jitsi_room_name=jitsi_room_name,
            jitsi_room_password=jitsi_password
        )
        
        await db.live_sessions.insert_one(live_session.dict())
        
        # Programmer les notifications seulement si une date est définie
        if session_data.scheduled_start:
            notification_message = f"Une session live '{session_data.title}' est programmée pour le {session_data.scheduled_start.strftime('%d/%m/%Y à %H:%M')}"
            await send_live_notification(live_session.id, "live_scheduled", notification_message)
        
        return {
            "message": "Live session created successfully",
            "session_id": live_session.id,
            "jitsi_room_name": jitsi_room_name,
            "scheduled_start": session_data.scheduled_start.isoformat() if session_data.scheduled_start else None
        }
        
    except Exception as e:
        logger.error(f"Error creating live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error creating live session")

@api_router.get("/live-sessions")
async def get_live_sessions(
    course_id: Optional[str] = None,
    status: Optional[LiveSessionStatus] = None,
    limit: int = 50,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les sessions live"""
    try:
        query = {}
        
        # Filtrage par cours
        if course_id:
            query["course_id"] = course_id
        
        # Filtrage par statut
        if status:
            query["status"] = status
        
        # Contrôle d'accès selon le rôle
        if current_user.role == UserRole.TEACHER:
            query["teacher_id"] = current_user.id
        elif current_user.role == UserRole.STUDENT:
            # Étudiants voient seulement les sessions des cours auxquels ils sont inscrits
            enrollments = await db.enrollments.find({"student_id": current_user.id}).to_list(1000)
            enrolled_course_ids = [enrollment["course_id"] for enrollment in enrollments]
            if course_id:
                if course_id not in enrolled_course_ids:
                    raise HTTPException(status_code=403, detail="Not enrolled in this course")
            else:
                query["course_id"] = {"$in": enrolled_course_ids}
        
        sessions = await db.live_sessions.find(query).sort("scheduled_start", -1).limit(limit).to_list(limit)
        
        # Nettoyer les données et enrichir avec les informations de cours
        enriched_sessions = []
        for session in sessions:
            if "_id" in session:
                del session["_id"]
            
            # Ajouter les informations de cours
            course = await db.courses.find_one({"id": session["course_id"]})
            if course:
                session["course_title"] = course.get("title", "Cours inconnu")
                
                # Ajouter les informations du professeur
                teacher = await db.users.find_one({"id": session["teacher_id"]})
                if teacher:
                    ensure_user_fields(teacher)
                    session["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
            
            # Compter les participants pour les sessions actives
            if session["status"] == LiveSessionStatus.LIVE:
                participants = await db.live_participants.find({
                    "session_id": session["id"], 
                    "is_online": True
                }).to_list(1000)
                session["current_participants"] = len(participants)
            
            enriched_sessions.append(session)
        
        return enriched_sessions
        
    except Exception as e:
        logger.error(f"Error getting live sessions: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving live sessions")

@api_router.get("/live-sessions/{session_id}")
async def get_live_session(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer une session live spécifique"""
    try:
        session = await db.live_sessions.find_one({"id": session_id})
        if not session:
            raise HTTPException(status_code=404, detail="Live session not found")
        
        # Vérifier l'autorisation d'accès
        if current_user.role == UserRole.STUDENT:
            # Vérifier que l'étudiant est inscrit au cours
            enrollment = await db.enrollments.find_one({
                "student_id": current_user.id,
                "course_id": session["course_id"]
            })
            if not enrollment:
                raise HTTPException(status_code=403, detail="Not enrolled in this course")
        elif current_user.role == UserRole.TEACHER:
            # Vérifier que le professeur est propriétaire du cours
            if session["teacher_id"] != current_user.id:
                course = await db.courses.find_one({"id": session["course_id"]})
                if not course or course["teacher_id"] != current_user.id:
                    raise HTTPException(status_code=403, detail="Not authorized to access this live session")
        
        if "_id" in session:
            del session["_id"]
        
        # Enrichir avec les informations de cours et professeur
        course = await db.courses.find_one({"id": session["course_id"]})
        if course:
            session["course_title"] = course.get("title", "Cours inconnu")
        
        teacher = await db.users.find_one({"id": session["teacher_id"]})
        if teacher:
            ensure_user_fields(teacher)
            session["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
        
        # Ajouter les participants actuels
        participants = await db.live_participants.find({
            "session_id": session_id,
            "is_online": True
        }).to_list(1000)
        
        enriched_participants = []
        for participant in participants:
            user = await db.users.find_one({"id": participant["user_id"]})
            if user:
                ensure_user_fields(user)
                participant["user_name"] = f"{user.get('first_name', '')} {user.get('name', '')}".strip()
                participant["user_email"] = user.get("email", "")
                participant["user_role"] = user.get("role", "student")
            enriched_participants.append(participant)
        
        session["participants"] = enriched_participants
        session["current_participants_count"] = len(participants)
        
        return session
        
    except Exception as e:
        logger.error(f"Error getting live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving live session")

@api_router.put("/live-sessions/{session_id}")
async def update_live_session(
    session_id: str,
    session_data: LiveSessionUpdate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Mettre à jour une session live (Professeur/Admin seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers and admins can update live sessions")
    
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    # Vérifier l'autorisation
    if current_user.role == UserRole.TEACHER and session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this live session")
    
    try:
        update_data = {"updated_at": datetime.utcnow()}
        
        # Mettre à jour seulement les champs fournis
        for field, value in session_data.dict(exclude_unset=True).items():
            if value is not None:
                update_data[field] = value
        
        await db.live_sessions.update_one(
            {"id": session_id},
            {"$set": update_data}
        )
        
        return {"message": "Live session updated successfully"}
        
    except Exception as e:
        logger.error(f"Error updating live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error updating live session")

@api_router.post("/live-sessions/{session_id}/start")
async def start_live_session(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Démarrer une session live (Professeur seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers can start live sessions")
    
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if current_user.role == UserRole.TEACHER and session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to start this live session")
    
    try:
        # Mettre à jour le statut de la session
        await db.live_sessions.update_one(
            {"id": session_id},
            {"$set": {
                "status": LiveSessionStatus.LIVE,
                "actual_start": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            }}
        )
        
        # Créer le participant host (professeur)
        host_participant = LiveParticipant(
            session_id=session_id,
            user_id=current_user.id,
            role=LiveParticipantRole.HOST,
            joined_at=datetime.utcnow(),
            is_online=True,
            can_speak=True,
            can_video=True,
            can_screen_share=True
        )
        await db.live_participants.insert_one(host_participant.dict())
        
        # Envoyer notifications de début
        notification_message = f"🔴 LIVE EN COURS: '{session['title']}' a commencé ! Rejoignez maintenant."
        await send_live_notification(session_id, "live_started", notification_message)
        
        return {
            "message": "Live session started successfully",
            "session_id": session_id,
            "jitsi_room_name": session["jitsi_room_name"],
            "jitsi_password": session.get("jitsi_room_password", ""),
            "started_at": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error starting live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error starting live session")

@api_router.post("/live-sessions/{session_id}/end")
async def end_live_session(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Terminer une session live (Professeur seulement)"""
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Only teachers can end live sessions")
    
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if current_user.role == UserRole.TEACHER and session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to end this live session")
    
    try:
        # Mettre à jour le statut de la session
        await db.live_sessions.update_one(
            {"id": session_id},
            {"$set": {
                "status": LiveSessionStatus.ENDED,
                "actual_end": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            }}
        )
        
        # Marquer tous les participants comme déconnectés
        await db.live_participants.update_many(
            {"session_id": session_id, "is_online": True},
            {"$set": {
                "is_online": False,
                "left_at": datetime.utcnow()
            }}
        )
        
        # Créer les analytics de la session
        await create_session_analytics(session_id)
        
        # Envoyer notification de fin
        notification_message = f"La session live '{session['title']}' est terminée. Le replay sera bientôt disponible."
        await send_live_notification(session_id, "live_ended", notification_message)
        
        return {
            "message": "Live session ended successfully",
            "session_id": session_id,
            "ended_at": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error ending live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error ending live session")

# Endpoints de participation

@api_router.post("/live-sessions/{session_id}/join")
async def join_live_session(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Rejoindre une session live"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if session["status"] != LiveSessionStatus.LIVE:
        raise HTTPException(status_code=400, detail="Live session is not currently active")
    
    # Vérifier l'autorisation d'accès
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id,
            "course_id": session["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    try:
        # Vérifier si le participant existe déjà
        existing_participant = await db.live_participants.find_one({
            "session_id": session_id,
            "user_id": current_user.id
        })
        
        if existing_participant:
            # Mettre à jour comme en ligne
            await db.live_participants.update_one(
                {"id": existing_participant["id"]},
                {"$set": {
                    "is_online": True,
                    "joined_at": datetime.utcnow()
                }}
            )
        else:
            # Créer un nouveau participant
            participant = LiveParticipant(
                session_id=session_id,
                user_id=current_user.id,
                role=LiveParticipantRole.HOST if current_user.id == session["teacher_id"] else LiveParticipantRole.PARTICIPANT,
                joined_at=datetime.utcnow(),
                is_online=True,
                can_speak=current_user.id == session["teacher_id"],
                can_video=current_user.id == session["teacher_id"],
                can_screen_share=current_user.id == session["teacher_id"]
            )
            await db.live_participants.insert_one(participant.dict())
        
        return {
            "message": "Successfully joined live session",
            "session_id": session_id,
            "jitsi_room_name": session["jitsi_room_name"],
            "jitsi_password": session.get("jitsi_room_password", ""),
            "user_role": "host" if current_user.id == session["teacher_id"] else "participant"
        }
        
    except Exception as e:
        logger.error(f"Error joining live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error joining live session")

@api_router.post("/live-sessions/{session_id}/leave")
async def leave_live_session(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Quitter une session live"""
    try:
        participant = await db.live_participants.find_one({
            "session_id": session_id,
            "user_id": current_user.id
        })
        
        if participant:
            # Calculer la durée de participation
            if participant.get("joined_at"):
                duration = int((datetime.utcnow() - participant["joined_at"]).total_seconds())
                
                await db.live_participants.update_one(
                    {"id": participant["id"]},
                    {"$set": {
                        "is_online": False,
                        "left_at": datetime.utcnow()
                    },
                    "$inc": {
                        "total_duration_seconds": duration
                    }}
                )
        
        return {"message": "Successfully left live session"}
        
    except Exception as e:
        logger.error(f"Error leaving live session: {str(e)}")
        raise HTTPException(status_code=500, detail="Error leaving live session")

async def create_session_analytics(session_id: str):
    """Créer les analytics d'une session terminée"""
    try:
        # Récupérer tous les participants
        participants = await db.live_participants.find({"session_id": session_id}).to_list(1000)
        
        # Calculer les statistiques
        total_participants = len(participants)
        peak_participants = len([p for p in participants if p.get("is_online", False)])
        
        total_duration = sum(p.get("total_duration_seconds", 0) for p in participants)
        avg_duration = total_duration // total_participants if total_participants > 0 else 0
        
        # Compter les interactions
        total_messages = await db.live_chat_messages.count_documents({"session_id": session_id})
        total_reactions = await db.live_reactions.count_documents({"session_id": session_id})
        total_polls = await db.live_polls.count_documents({"session_id": session_id})
        total_qa = await db.live_qa_questions.count_documents({"session_id": session_id})
        
        # Calculer le score d'engagement (0-100)
        engagement_score = min(100, (
            (total_messages * 2) + 
            (total_reactions * 1) + 
            (total_polls * 10) + 
            (total_qa * 5) + 
            (avg_duration / 60)  # Minutes de présence moyenne
        ) / max(1, total_participants))
        
        # Créer l'analytics
        analytics = LiveSessionAnalytics(
            session_id=session_id,
            peak_participants=peak_participants,
            total_participants=total_participants,
            average_duration_seconds=avg_duration,
            total_messages=total_messages,
            total_reactions=total_reactions,
            total_polls=total_polls,
            total_qa_questions=total_qa,
            engagement_score=engagement_score
        )
        
        await db.live_session_analytics.insert_one(analytics.dict())
        logger.info(f"Analytics created for session {session_id}")
        
    except Exception as e:
        logger.error(f"Error creating session analytics: {str(e)}")

# Endpoints pour le chat en temps réel

@api_router.post("/live-sessions/{session_id}/chat")
async def send_chat_message(
    session_id: str,
    message_data: LiveChatMessageCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Envoyer un message dans le chat"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if not session.get("enable_chat", True):
        raise HTTPException(status_code=403, detail="Chat is disabled for this session")
    
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id,
        "is_online": True
    })
    if not participant:
        raise HTTPException(status_code=403, detail="You must join the session to send messages")
    
    try:
        message = LiveChatMessage(
            session_id=session_id,
            user_id=current_user.id,
            message=message_data.message,
            is_private=message_data.is_private,
            replied_to=message_data.replied_to
        )
        
        await db.live_chat_messages.insert_one(message.dict())
        
        # Incrémenter le compteur de messages du participant
        await db.live_participants.update_one(
            {"id": participant["id"]},
            {"$inc": {"message_count": 1}}
        )
        
        return {
            "message": "Message sent successfully",
            "message_id": message.id,
            "created_at": message.created_at.isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error sending chat message: {str(e)}")
        raise HTTPException(status_code=500, detail="Error sending message")

@api_router.get("/live-sessions/{session_id}/chat")
async def get_chat_messages(
    session_id: str,
    limit: int = 50,
    before: Optional[str] = None,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les messages du chat"""
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id
    })
    if not participant:
        raise HTTPException(status_code=403, detail="You must join the session to view messages")
    
    try:
        query = {
            "session_id": session_id,
            "is_deleted": False
        }
        
        # Si c'est un étudiant, ne pas montrer les messages privés des autres
        if current_user.role == UserRole.STUDENT:
            query["$or"] = [
                {"is_private": False},
                {"user_id": current_user.id, "is_private": True}
            ]
        
        # Pagination
        if before:
            before_message = await db.live_chat_messages.find_one({"id": before})
            if before_message:
                query["created_at"] = {"$lt": before_message["created_at"]}
        
        messages = await db.live_chat_messages.find(query).sort("created_at", -1).limit(limit).to_list(limit)
        
        # Enrichir avec les informations utilisateur
        enriched_messages = []
        for message in messages:
            if "_id" in message:
                del message["_id"]
            
            user = await db.users.find_one({"id": message["user_id"]})
            if user:
                ensure_user_fields(user)
                message["user_name"] = f"{user.get('first_name', '')} {user.get('name', '')}".strip()
                message["user_role"] = user.get("role", "student")
            
            enriched_messages.append(message)
        
        # Inverser pour avoir les messages dans l'ordre chronologique
        enriched_messages.reverse()
        
        return enriched_messages
        
    except Exception as e:
        logger.error(f"Error getting chat messages: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving messages")

@api_router.delete("/live-sessions/{session_id}/chat/{message_id}")
async def delete_chat_message(
    session_id: str,
    message_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Supprimer un message du chat"""
    message = await db.live_chat_messages.find_one({"id": message_id, "session_id": session_id})
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    
    # Seul l'auteur du message, le professeur, ou un admin peut le supprimer
    session = await db.live_sessions.find_one({"id": session_id})
    can_delete = (
        message["user_id"] == current_user.id or 
        current_user.role == UserRole.ADMIN or
        (session and session["teacher_id"] == current_user.id)
    )
    
    if not can_delete:
        raise HTTPException(status_code=403, detail="Not authorized to delete this message")
    
    try:
        await db.live_chat_messages.update_one(
            {"id": message_id},
            {"$set": {
                "is_deleted": True,
                "deleted_by": current_user.id
            }}
        )
        
        return {"message": "Message deleted successfully"}
        
    except Exception as e:
        logger.error(f"Error deleting chat message: {str(e)}")
        raise HTTPException(status_code=500, detail="Error deleting message")

# Endpoints pour les réactions

@api_router.post("/live-sessions/{session_id}/reactions")
async def send_reaction(
    session_id: str,
    reaction_type: LiveReactionType,
    current_user: UserResponse = Depends(get_current_user)
):
    """Envoyer une réaction"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if not session.get("enable_reactions", True):
        raise HTTPException(status_code=403, detail="Reactions are disabled for this session")
    
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id,
        "is_online": True
    })
    if not participant:
        raise HTTPException(status_code=403, detail="You must join the session to send reactions")
    
    try:
        reaction = LiveReaction(
            session_id=session_id,
            user_id=current_user.id,
            reaction_type=reaction_type
        )
        
        await db.live_reactions.insert_one(reaction.dict())
        
        # Incrémenter le compteur de réactions du participant
        await db.live_participants.update_one(
            {"id": participant["id"]},
            {"$inc": {"reaction_count": 1}}
        )
        
        return {
            "message": "Reaction sent successfully",
            "reaction_id": reaction.id,
            "reaction_type": reaction_type
        }
        
    except Exception as e:
        logger.error(f"Error sending reaction: {str(e)}")
        raise HTTPException(status_code=500, detail="Error sending reaction")

@api_router.get("/live-sessions/{session_id}/reactions")
async def get_recent_reactions(
    session_id: str,
    limit: int = 20,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les réactions récentes"""
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id
    })
    if not participant:
        raise HTTPException(status_code=403, detail="Access denied")
    
    try:
        # Récupérer les réactions des 30 dernières secondes
        cutoff_time = datetime.utcnow() - timedelta(seconds=30)
        
        reactions = await db.live_reactions.find({
            "session_id": session_id,
            "created_at": {"$gte": cutoff_time}
        }).sort("created_at", -1).limit(limit).to_list(limit)
        
        # Grouper par type de réaction pour l'affichage
        reaction_counts = {}
        recent_reactions = []
        
        for reaction in reactions:
            if "_id" in reaction:
                del reaction["_id"]
            
            reaction_type = reaction["reaction_type"]
            if reaction_type not in reaction_counts:
                reaction_counts[reaction_type] = 0
            reaction_counts[reaction_type] += 1
            
            # Ajouter les détails utilisateur pour les réactions récentes
            user = await db.users.find_one({"id": reaction["user_id"]})
            if user and len(recent_reactions) < 10:  # Limiter les détails aux 10 plus récentes
                ensure_user_fields(user)
                reaction["user_name"] = f"{user.get('first_name', '')} {user.get('name', '')}".strip()
                recent_reactions.append(reaction)
        
        return {
            "reaction_counts": reaction_counts,
            "recent_reactions": recent_reactions
        }
        
    except Exception as e:
        logger.error(f"Error getting reactions: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving reactions")

# Endpoints pour les sondages

@api_router.post("/live-sessions/{session_id}/polls")
async def create_poll(
    session_id: str,
    poll_data: LivePollCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Créer un sondage (Professeur seulement)"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if not session.get("enable_polls", True):
        raise HTTPException(status_code=403, detail="Polls are disabled for this session")
    
    # Seul le professeur peut créer des sondages
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN] or session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Only the session host can create polls")
    
    try:
        poll = LivePoll(
            session_id=session_id,
            created_by=current_user.id,
            title=poll_data.title,
            description=poll_data.description,
            poll_type=poll_data.poll_type,
            options=poll_data.options,
            min_rating=poll_data.min_rating,
            max_rating=poll_data.max_rating,
            is_anonymous=poll_data.is_anonymous,
            multiple_answers=poll_data.multiple_answers
        )
        
        await db.live_polls.insert_one(poll.dict())
        
        return {
            "message": "Poll created successfully",
            "poll_id": poll.id,
            "poll": poll.dict()
        }
        
    except Exception as e:
        logger.error(f"Error creating poll: {str(e)}")
        raise HTTPException(status_code=500, detail="Error creating poll")

@api_router.get("/live-sessions/{session_id}/polls")
async def get_polls(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les sondages d'une session"""
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id
    })
    if not participant:
        raise HTTPException(status_code=403, detail="Access denied")
    
    try:
        polls = await db.live_polls.find({"session_id": session_id}).sort("created_at", -1).to_list(100)
        
        enriched_polls = []
        for poll in polls:
            if "_id" in poll:
                del poll["_id"]
            
            # Compter les réponses
            responses = await db.live_poll_responses.find({"poll_id": poll["id"]}).to_list(1000)
            poll["response_count"] = len(responses)
            
            # Vérifier si l'utilisateur actuel a répondu
            user_response = await db.live_poll_responses.find_one({
                "poll_id": poll["id"],
                "user_id": current_user.id
            })
            poll["user_has_responded"] = user_response is not None
            
            # Si le sondage est terminé ou que l'utilisateur est le créateur, montrer les résultats
            if not poll["is_active"] or poll["created_by"] == current_user.id:
                poll["results"] = await calculate_poll_results(poll["id"])
            
            enriched_polls.append(poll)
        
        return enriched_polls
        
    except Exception as e:
        logger.error(f"Error getting polls: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving polls")

@api_router.post("/live-sessions/{session_id}/polls/{poll_id}/respond")
async def respond_to_poll(
    session_id: str,
    poll_id: str,
    response_data: LivePollResponseCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Répondre à un sondage"""
    poll = await db.live_polls.find_one({"id": poll_id, "session_id": session_id})
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    
    if not poll["is_active"]:
        raise HTTPException(status_code=400, detail="Poll is no longer active")
    
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id,
        "is_online": True
    })
    if not participant:
        raise HTTPException(status_code=403, detail="You must join the session to respond to polls")
    
    # Vérifier si l'utilisateur a déjà répondu
    existing_response = await db.live_poll_responses.find_one({
        "poll_id": poll_id,
        "user_id": current_user.id
    })
    if existing_response and not poll.get("multiple_answers", False):
        raise HTTPException(status_code=400, detail="You have already responded to this poll")
    
    try:
        response = LivePollResponse(
            poll_id=poll_id,
            user_id=current_user.id,
            session_id=session_id,
            selected_options=response_data.selected_options,
            rating_value=response_data.rating_value,
            text_response=response_data.text_response
        )
        
        await db.live_poll_responses.insert_one(response.dict())
        
        return {
            "message": "Poll response submitted successfully",
            "response_id": response.id
        }
        
    except Exception as e:
        logger.error(f"Error responding to poll: {str(e)}")
        raise HTTPException(status_code=500, detail="Error submitting poll response")

@api_router.put("/live-sessions/{session_id}/polls/{poll_id}/close")
async def close_poll(
    session_id: str,
    poll_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Fermer un sondage (Professeur seulement)"""
    poll = await db.live_polls.find_one({"id": poll_id, "session_id": session_id})
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    
    session = await db.live_sessions.find_one({"id": session_id})
    if not session or session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Only the session host can close polls")
    
    try:
        await db.live_polls.update_one(
            {"id": poll_id},
            {"$set": {
                "is_active": False,
                "ended_at": datetime.utcnow()
            }}
        )
        
        # Calculer et retourner les résultats
        results = await calculate_poll_results(poll_id)
        
        return {
            "message": "Poll closed successfully",
            "results": results
        }
        
    except Exception as e:
        logger.error(f"Error closing poll: {str(e)}")
        raise HTTPException(status_code=500, detail="Error closing poll")

async def calculate_poll_results(poll_id: str):
    """Calculer les résultats d'un sondage"""
    try:
        poll = await db.live_polls.find_one({"id": poll_id})
        if not poll:
            return {}
        
        responses = await db.live_poll_responses.find({"poll_id": poll_id}).to_list(1000)
        total_responses = len(responses)
        
        if poll["poll_type"] == LivePollType.MULTIPLE_CHOICE:
            option_counts = {}
            for i, option in enumerate(poll["options"]):
                count = sum(1 for r in responses if i in r.get("selected_options", []))
                option_counts[option] = {
                    "count": count,
                    "percentage": (count / total_responses * 100) if total_responses > 0 else 0
                }
            return {
                "type": "multiple_choice",
                "total_responses": total_responses,
                "options": option_counts
            }
        
        elif poll["poll_type"] == LivePollType.RATING:
            ratings = [r.get("rating_value", 0) for r in responses if r.get("rating_value")]
            avg_rating = sum(ratings) / len(ratings) if ratings else 0
            rating_counts = {}
            for i in range(poll["min_rating"], poll["max_rating"] + 1):
                rating_counts[str(i)] = ratings.count(i)
            
            return {
                "type": "rating",
                "total_responses": total_responses,
                "average_rating": round(avg_rating, 2),
                "rating_distribution": rating_counts
            }
        
        elif poll["poll_type"] == LivePollType.YES_NO:
            yes_count = sum(1 for r in responses if 0 in r.get("selected_options", []))
            no_count = total_responses - yes_count
            
            return {
                "type": "yes_no",
                "total_responses": total_responses,
                "yes": {
                    "count": yes_count,
                    "percentage": (yes_count / total_responses * 100) if total_responses > 0 else 0
                },
                "no": {
                    "count": no_count,
                    "percentage": (no_count / total_responses * 100) if total_responses > 0 else 0
                }
            }
        
        elif poll["poll_type"] == LivePollType.TEXT:
            text_responses = [r.get("text_response", "") for r in responses if r.get("text_response")]
            return {
                "type": "text",
                "total_responses": total_responses,
                "responses": text_responses
            }
        
        return {}
        
    except Exception as e:
        logger.error(f"Error calculating poll results: {str(e)}")
        return {}

# Endpoints Q&A

@api_router.post("/live-sessions/{session_id}/qa")
async def ask_question(
    session_id: str,
    question_data: LiveQAQuestionCreate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Poser une question dans le Q&A"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if not session.get("enable_qa", True):
        raise HTTPException(status_code=403, detail="Q&A is disabled for this session")
    
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id,
        "is_online": True
    })
    if not participant:
        raise HTTPException(status_code=403, detail="You must join the session to ask questions")
    
    try:
        question = LiveQAQuestion(
            session_id=session_id,
            user_id=current_user.id,
            question=question_data.question
        )
        
        await db.live_qa_questions.insert_one(question.dict())
        
        return {
            "message": "Question submitted successfully",
            "question_id": question.id
        }
        
    except Exception as e:
        logger.error(f"Error submitting question: {str(e)}")
        raise HTTPException(status_code=500, detail="Error submitting question")

@api_router.get("/live-sessions/{session_id}/qa")
async def get_qa_questions(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les questions Q&A"""
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id
    })
    if not participant:
        raise HTTPException(status_code=403, detail="Access denied")
    
    try:
        questions = await db.live_qa_questions.find({"session_id": session_id}).sort("upvotes", -1).to_list(100)
        
        enriched_questions = []
        for question in questions:
            if "_id" in question:
                del question["_id"]
            
            # Ajouter les informations utilisateur
            user = await db.users.find_one({"id": question["user_id"]})
            if user:
                ensure_user_fields(user)
                question["user_name"] = f"{user.get('first_name', '')} {user.get('name', '')}".strip()
            
            # Ajouter les informations de celui qui a répondu
            if question.get("answered_by"):
                answerer = await db.users.find_one({"id": question["answered_by"]})
                if answerer:
                    ensure_user_fields(answerer)
                    question["answered_by_name"] = f"{answerer.get('first_name', '')} {answerer.get('name', '')}".strip()
            
            enriched_questions.append(question)
        
        return enriched_questions
        
    except Exception as e:
        logger.error(f"Error getting Q&A questions: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving questions")

@api_router.post("/live-sessions/{session_id}/qa/{question_id}/answer")
async def answer_question(
    session_id: str,
    question_id: str,
    answer_data: LiveQAAnswer,
    current_user: UserResponse = Depends(get_current_user)
):
    """Répondre à une question (Professeur seulement)"""
    question = await db.live_qa_questions.find_one({"id": question_id, "session_id": session_id})
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    
    session = await db.live_sessions.find_one({"id": session_id})
    if not session or session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Only the session host can answer questions")
    
    try:
        await db.live_qa_questions.update_one(
            {"id": question_id},
            {"$set": {
                "is_answered": True,
                "answer": answer_data.answer,
                "answered_by": current_user.id,
                "answered_at": datetime.utcnow()
            }}
        )
        
        return {"message": "Question answered successfully"}
        
    except Exception as e:
        logger.error(f"Error answering question: {str(e)}")
        raise HTTPException(status_code=500, detail="Error answering question")

@api_router.post("/live-sessions/{session_id}/qa/{question_id}/upvote")
async def upvote_question(
    session_id: str,
    question_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Voter pour une question pour la prioriser"""
    question = await db.live_qa_questions.find_one({"id": question_id, "session_id": session_id})
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    
    # Vérifier que l'utilisateur participe à la session
    participant = await db.live_participants.find_one({
        "session_id": session_id,
        "user_id": current_user.id,
        "is_online": True
    })
    if not participant:
        raise HTTPException(status_code=403, detail="Access denied")
    
    try:
        await db.live_qa_questions.update_one(
            {"id": question_id},
            {"$inc": {"upvotes": 1}}
        )
        
        return {"message": "Question upvoted successfully"}
        
    except Exception as e:
        logger.error(f"Error upvoting question: {str(e)}")
        raise HTTPException(status_code=500, detail="Error upvoting question")

# Endpoints gestion des participants

@api_router.get("/live-sessions/{session_id}/participants")
async def get_session_participants(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer la liste des participants"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    # Seul le professeur peut voir tous les participants
    if current_user.role not in [UserRole.TEACHER, UserRole.ADMIN] or session["teacher_id"] != current_user.id:
        # Les étudiants ne voient que le nombre total
        participant_count = await db.live_participants.count_documents({
            "session_id": session_id,
            "is_online": True
        })
        return {"total_participants": participant_count}
    
    try:
        participants = await db.live_participants.find({
            "session_id": session_id,
            "is_online": True
        }).to_list(1000)
        
        enriched_participants = []
        for participant in participants:
            if "_id" in participant:
                del participant["_id"]
            
            user = await db.users.find_one({"id": participant["user_id"]})
            if user:
                ensure_user_fields(user)
                participant["user_name"] = f"{user.get('first_name', '')} {user.get('name', '')}".strip()
                participant["user_email"] = user.get("email", "")
                participant["user_role"] = user.get("role", "student")
            
            enriched_participants.append(participant)
        
        return {
            "total_participants": len(participants),
            "participants": enriched_participants
        }
        
    except Exception as e:
        logger.error(f"Error getting participants: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving participants")

@api_router.put("/live-sessions/{session_id}/participants/{participant_id}")
async def update_participant_permissions(
    session_id: str,
    participant_id: str,
    permissions: LiveParticipantUpdate,
    current_user: UserResponse = Depends(get_current_user)
):
    """Mettre à jour les permissions d'un participant (Professeur seulement)"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Only the session host can manage participants")
    
    participant = await db.live_participants.find_one({"id": participant_id, "session_id": session_id})
    if not participant:
        raise HTTPException(status_code=404, detail="Participant not found")
    
    try:
        update_data = {}
        for field, value in permissions.dict(exclude_unset=True).items():
            if value is not None:
                update_data[field] = value
        
        if update_data:
            await db.live_participants.update_one(
                {"id": participant_id},
                {"$set": update_data}
            )
        
        return {"message": "Participant permissions updated successfully"}
        
    except Exception as e:
        logger.error(f"Error updating participant permissions: {str(e)}")
        raise HTTPException(status_code=500, detail="Error updating permissions")

# Endpoints pour les enregistrements et replays

@api_router.post("/live-sessions/{session_id}/recording/start")
async def start_recording(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Démarrer l'enregistrement (Professeur seulement)"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    if session["teacher_id"] != current_user.id:
        raise HTTPException(status_code=403, detail="Only the session host can start recording")
    
    if not session.get("enable_recording", False):
        raise HTTPException(status_code=403, detail="Recording is disabled for this session")
    
    try:
        # Pour l'instant, nous créons juste l'enregistrement dans la DB
        # L'enregistrement réel sera géré par Jitsi Meet
        recording = LiveRecording(
            session_id=session_id,
            title=f"Enregistrement - {session['title']}"
        )
        
        await db.live_recordings.insert_one(recording.dict())
        
        return {
            "message": "Recording started successfully",
            "recording_id": recording.id
        }
        
    except Exception as e:
        logger.error(f"Error starting recording: {str(e)}")
        raise HTTPException(status_code=500, detail="Error starting recording")

@api_router.get("/live-sessions/{session_id}/recordings")
async def get_session_recordings(
    session_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les enregistrements d'une session"""
    session = await db.live_sessions.find_one({"id": session_id})
    if not session:
        raise HTTPException(status_code=404, detail="Live session not found")
    
    # Vérifier l'accès au cours
    if current_user.role == UserRole.STUDENT:
        enrollment = await db.enrollments.find_one({
            "student_id": current_user.id,
            "course_id": session["course_id"]
        })
        if not enrollment:
            raise HTTPException(status_code=403, detail="Not enrolled in this course")
    
    try:
        recordings = await db.live_recordings.find({
            "session_id": session_id,
            "is_available": True
        }).sort("created_at", -1).to_list(100)
        
        # Nettoyer les données
        for recording in recordings:
            if "_id" in recording:
                del recording["_id"]
        
        return recordings
        
    except Exception as e:
        logger.error(f"Error getting recordings: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving recordings")

@api_router.post("/live-recordings/{recording_id}/view")
async def track_recording_view(
    recording_id: str,
    current_user: UserResponse = Depends(get_current_user)
):
    """Enregistrer une vue de replay"""
    recording = await db.live_recordings.find_one({"id": recording_id})
    if not recording:
        raise HTTPException(status_code=404, detail="Recording not found")
    
    try:
        # Incrémenter le compteur de vues
        await db.live_recordings.update_one(
            {"id": recording_id},
            {"$inc": {"view_count": 1}}
        )
        
        # TODO: Enregistrer dans l'historique de visionnage de l'utilisateur
        # pour les statistiques et le suivi de progression
        
        return {"message": "View recorded successfully"}
        
    except Exception as e:
        logger.error(f"Error tracking recording view: {str(e)}")
        raise HTTPException(status_code=500, detail="Error tracking view")

# Endpoints d'administration pour les lives

@api_router.get("/admin/live-sessions")
async def get_all_live_sessions(
    status: Optional[LiveSessionStatus] = None,
    limit: int = 100,
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer toutes les sessions live (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        query = {}
        if status:
            query["status"] = status
        
        sessions = await db.live_sessions.find(query).sort("created_at", -1).limit(limit).to_list(limit)
        
        # Enrichir avec les informations
        enriched_sessions = []
        for session in sessions:
            if "_id" in session:
                del session["_id"]
            
            # Informations de cours
            course = await db.courses.find_one({"id": session["course_id"]})
            if course:
                session["course_title"] = course.get("title", "Cours inconnu")
            
            # Informations de professeur
            teacher = await db.users.find_one({"id": session["teacher_id"]})
            if teacher:
                ensure_user_fields(teacher)
                session["teacher_name"] = f"{teacher.get('first_name', '')} {teacher.get('name', '')}".strip()
            
            # Statistiques
            participants_count = await db.live_participants.count_documents({"session_id": session["id"]})
            session["total_participants"] = participants_count
            
            enriched_sessions.append(session)
        
        return enriched_sessions
        
    except Exception as e:
        logger.error(f"Error getting all live sessions: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving live sessions")

@api_router.get("/admin/live-statistics")
async def get_live_statistics(
    current_user: UserResponse = Depends(get_current_user)
):
    """Récupérer les statistiques globales des lives (Admin seulement)"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    try:
        # Statistiques générales
        total_sessions = await db.live_sessions.count_documents({})
        live_sessions = await db.live_sessions.count_documents({"status": LiveSessionStatus.LIVE})
        completed_sessions = await db.live_sessions.count_documents({"status": LiveSessionStatus.ENDED})
        
        # Statistiques de participation
        total_participants = await db.live_participants.count_documents({})
        online_participants = await db.live_participants.count_documents({"is_online": True})
        
        # Statistiques d'engagement
        total_messages = await db.live_chat_messages.count_documents({})
        total_reactions = await db.live_reactions.count_documents({})
        total_polls = await db.live_polls.count_documents({})
        total_qa_questions = await db.live_qa_questions.count_documents({})
        
        # Statistiques des enregistrements
        total_recordings = await db.live_recordings.count_documents({})
        available_recordings = await db.live_recordings.count_documents({"is_available": True})
        
        # Calcul des moyennes
        analytics_data = await db.live_session_analytics.find({}).to_list(1000)
        avg_engagement = sum(a.get("engagement_score", 0) for a in analytics_data) / len(analytics_data) if analytics_data else 0
        avg_duration = sum(a.get("average_duration_seconds", 0) for a in analytics_data) / len(analytics_data) if analytics_data else 0
        
        return {
            "sessions": {
                "total": total_sessions,
                "live": live_sessions,
                "completed": completed_sessions,
                "scheduled": total_sessions - live_sessions - completed_sessions
            },
            "participants": {
                "total_unique": total_participants,
                "currently_online": online_participants
            },
            "engagement": {
                "total_messages": total_messages,
                "total_reactions": total_reactions,
                "total_polls": total_polls,
                "total_qa_questions": total_qa_questions,
                "average_engagement_score": round(avg_engagement, 2)
            },
            "recordings": {
                "total": total_recordings,
                "available": available_recordings
            },
            "averages": {
                "session_duration_minutes": round(avg_duration / 60, 2),
                "engagement_score": round(avg_engagement, 2)
            }
        }
        
    except Exception as e:
        logger.error(f"Error getting live statistics: {str(e)}")
        raise HTTPException(status_code=500, detail="Error retrieving live statistics")

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

async def create_default_admin():
    """Créer le compte administrateur par défaut s'il n'existe pas"""
    try:
        # Vérifier si le compte admin existe déjà
        existing_admin = await db.users.find_one({"email": "contact.perfecttec@gmail.com"})
        if existing_admin:
            logger.info("Default admin account already exists")
            return
        
        # Créer le compte administrateur par défaut
        admin_user = User(
            email="contact.perfecttec@gmail.com",
            password=hash_password("demo123"),
            name="Administrateur Système",
            first_name="Admin",
            role=UserRole.ADMIN,
            profile_picture="",
            updated_at=datetime.utcnow()
        )
        
        await db.users.insert_one(admin_user.dict())
        logger.info("Default admin account created successfully")
        print("✅ Compte administrateur créé:")
        print("   Email: contact.perfecttec@gmail.com")
        print("   Mot de passe: demo123")
        print("   Rôle: Administrateur")
        
    except Exception as e:
        logger.error(f"Failed to create default admin account: {e}")

@app.on_event("startup")
async def startup_event():
    """Event triggered on application startup"""
    await create_default_admin()

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()