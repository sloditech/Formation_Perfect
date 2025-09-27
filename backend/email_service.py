from sendgrid import SendGridAPIClient
from sendgrid.helpers.mail import Mail
import os
import logging
from typing import Optional

# Configure logging
logger = logging.getLogger(__name__)

class EmailDeliveryError(Exception):
    """Exception raised when email delivery fails"""
    pass

def send_email(to: str, subject: str, html_content: str, plain_content: Optional[str] = None):
    """
    Send email via SendGrid
    
    Args:
        to: Recipient email address
        subject: Email subject line
        html_content: Email content in HTML format
        plain_content: Email content in plain text (optional)
    
    Returns:
        bool: True if email sent successfully, False otherwise
    
    Raises:
        EmailDeliveryError: If email delivery fails
    """
    try:
        # Get environment variables
        api_key = os.getenv('SENDGRID_API_KEY')
        sender_email = os.getenv('SENDER_EMAIL')
        
        if not api_key:
            raise EmailDeliveryError("SendGrid API key not configured")
        if not sender_email:
            raise EmailDeliveryError("Sender email not configured")
        
        # Create email message
        message = Mail(
            from_email=sender_email,
            to_emails=to,
            subject=subject,
            html_content=html_content,
            plain_text_content=plain_content
        )
        
        # Send email
        sg = SendGridAPIClient(api_key)
        response = sg.send(message)
        
        # Check if email was accepted for delivery
        if response.status_code == 202:
            logger.info(f"Email sent successfully to {to}")
            return True
        else:
            logger.error(f"SendGrid returned status code: {response.status_code}")
            raise EmailDeliveryError(f"SendGrid API returned status code: {response.status_code}")
            
    except Exception as e:
        # Log the error but don't raise it to avoid breaking the application
        logger.error(f"Failed to send email to {to}: {str(e)}")
        
        # Fallback: Log email content for debugging
        logger.info(f"EMAIL FALLBACK - Would send to {to}")
        logger.info(f"Subject: {subject}")
        logger.info(f"Content: {plain_content or 'HTML content'}")
        
        # Return False to indicate email wasn't sent via SendGrid
        return False

def send_reset_email(email: str, reset_token: str):
    """
    Send password reset email with reset token
    
    Args:
        email: User's email address
        reset_token: Password reset token (6-digit code)
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        # Email subject
        subject = "Code de réinitialisation de votre mot de passe - Plateforme d'apprentissage"
        
        # HTML email template avec le code bien visible
        html_content = f"""
        <!DOCTYPE html>
        <html lang="fr">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Code de réinitialisation de mot de passe</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 20px;
                    background-color: #f5f5f5;
                }}
                .container {{
                    background-color: white;
                    border-radius: 10px;
                    overflow: hidden;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    background-color: #3b82f6;
                    color: white;
                    padding: 30px 20px;
                    text-align: center;
                }}
                .header h1 {{
                    margin: 0;
                    font-size: 24px;
                }}
                .content {{
                    padding: 30px;
                }}
                .code-container {{
                    background-color: #f8fafc;
                    border: 2px solid #3b82f6;
                    border-radius: 8px;
                    padding: 25px;
                    text-align: center;
                    margin: 25px 0;
                }}
                .reset-code {{
                    font-size: 36px;
                    font-weight: bold;
                    color: #3b82f6;
                    letter-spacing: 8px;
                    font-family: 'Courier New', monospace;
                    margin: 10px 0;
                }}
                .code-label {{
                    font-size: 14px;
                    color: #6b7280;
                    margin-bottom: 10px;
                }}
                .instructions {{
                    background-color: #dbeafe;
                    border-left: 4px solid #3b82f6;
                    padding: 15px;
                    margin: 20px 0;
                }}
                .warning {{
                    background-color: #fef2f2;
                    border-left: 4px solid #ef4444;
                    padding: 15px;
                    margin: 20px 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 30px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
                .steps {{
                    background-color: #f9fafb;
                    padding: 20px;
                    border-radius: 6px;
                    margin: 20px 0;
                }}
                .step {{
                    display: flex;
                    align-items: center;
                    margin: 10px 0;
                }}
                .step-number {{
                    background-color: #3b82f6;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    font-weight: bold;
                    margin-right: 12px;
                    flex-shrink: 0;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>🔒 Code de réinitialisation</h1>
                </div>
                
                <div class="content">
                    <h2>Bonjour,</h2>
                    
                    <p>Vous avez demandé une réinitialisation de votre mot de passe pour votre compte sur notre plateforme d'apprentissage en ligne.</p>
                    
                    <div class="instructions">
                        <strong>📋 Pour réinitialiser votre mot de passe :</strong>
                        <div class="steps">
                            <div class="step">
                                <div class="step-number">1</div>
                                <div>Copiez le code de réinitialisation ci-dessous</div>
                            </div>
                            <div class="step">
                                <div class="step-number">2</div>
                                <div>Retournez sur la page de connexion</div>
                            </div>
                            <div class="step">
                                <div class="step-number">3</div>
                                <div>Cliquez sur "Mot de passe oublié ?"</div>
                            </div>
                            <div class="step">
                                <div class="step-number">4</div>
                                <div>Entrez ce code et votre nouveau mot de passe</div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="code-container">
                        <div class="code-label">VOTRE CODE DE RÉINITIALISATION</div>
                        <div class="reset-code">{reset_token}</div>
                        <div style="font-size: 12px; color: #6b7280; margin-top: 10px;">
                            Copiez ce code exactement comme affiché
                        </div>
                    </div>
                    
                    <div class="warning">
                        <strong>⚠️ Important :</strong>
                        <ul style="margin: 10px 0; padding-left: 20px;">
                            <li>Ce code est valide pendant <strong>1 heure</strong> seulement</li>
                            <li>Utilisez exactement ce code : <strong>{reset_token}</strong></li>
                            <li>Si vous n'avez pas demandé cette réinitialisation, ignorez cet email</li>
                            <li>Ne partagez jamais ce code avec personne</li>
                        </ul>
                    </div>
                    
                    <p style="text-align: center; margin: 30px 0;">
                        <strong>Votre code de réinitialisation :</strong><br>
                        <span style="font-size: 24px; color: #3b82f6; font-weight: bold; background-color: #f0f9ff; padding: 10px 20px; border-radius: 6px; display: inline-block; margin-top: 10px; letter-spacing: 2px;">
                            {reset_token}
                        </span>
                    </p>
                </div>
                
                <div class="footer">
                    <p>Cet email a été envoyé automatiquement, merci de ne pas y répondre.</p>
                    <p>© 2025 Plateforme d'apprentissage en ligne - Tous droits réservés</p>
                </div>
            </div>
        </body>
        </html>
        """
        
        # Plain text version (fallback) avec le code bien visible
        plain_content = f"""
        CODE DE RÉINITIALISATION DE VOTRE MOT DE PASSE
        
        Bonjour,
        
        Vous avez demandé une réinitialisation de votre mot de passe pour votre compte sur notre plateforme d'apprentissage en ligne.
        
        ==========================================
        VOTRE CODE DE RÉINITIALISATION : {reset_token}
        ==========================================
        
        ÉTAPES POUR RÉINITIALISER VOTRE MOT DE PASSE :
        1. Copiez ce code : {reset_token}
        2. Retournez sur la page de connexion
        3. Cliquez sur "Mot de passe oublié ?"
        4. Entrez ce code et votre nouveau mot de passe
        
        IMPORTANT :
        - Ce code est valide pendant 1 heure seulement
        - Utilisez exactement ce code : {reset_token}
        - Si vous n'avez pas demandé cette réinitialisation, ignorez cet email
        - Ne partagez jamais ce code avec personne
        
        Votre code de réinitialisation : {reset_token}
        
        Cet email a été envoyé automatiquement, merci de ne pas y répondre.
        © 2025 Plateforme d'apprentissage en ligne
        """
        
        # Send the email
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send reset email to {email}: {str(e)}")
        raise EmailDeliveryError(f"Failed to send reset email: {str(e)}")

def send_welcome_email(email: str, name: str):
    """
    Send welcome email to new users
    
    Args:
        email: User's email address
        name: User's name
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = f"Bienvenue {name} ! Votre compte a été créé avec succès"
        
        html_content = f"""
        <!DOCTYPE html>
        <html lang="fr">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Bienvenue</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 20px;
                }}
                .header {{
                    background-color: #10b981;
                    color: white;
                    padding: 20px;
                    text-align: center;
                    border-radius: 8px 8px 0 0;
                }}
                .content {{
                    background-color: #f0fdf4;
                    padding: 30px;
                    border-radius: 0 0 8px 8px;
                }}
                .button {{
                    display: inline-block;
                    background-color: #10b981;
                    color: white;
                    padding: 12px 30px;
                    text-decoration: none;
                    border-radius: 6px;
                    margin: 20px 0;
                    font-weight: bold;
                }}
            </style>
        </head>
        <body>
            <div class="header">
                <h1>🎉 Bienvenue sur notre plateforme !</h1>
            </div>
            
            <div class="content">
                <h2>Bonjour {name},</h2>
                
                <p>Félicitations ! Votre compte a été créé avec succès sur notre plateforme d'apprentissage en ligne.</p>
                
                <p>Vous pouvez maintenant :</p>
                <ul>
                    <li>📚 Explorer nos cours disponibles</li>
                    <li>🎥 Regarder des vidéos de formation</li>
                    <li>📝 Prendre des quiz et tester vos connaissances</li>
                    <li>📊 Suivre votre progression</li>
                </ul>
                
                <div style="text-align: center;">
                    <a href="http://localhost:3000" class="button">Commencer l'apprentissage</a>
                </div>
                
                <p>Si vous avez des questions, n'hésitez pas à nous contacter.</p>
                
                <p>Bon apprentissage !</p>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Bienvenue {name} !
        
        Félicitations ! Votre compte a été créé avec succès sur notre plateforme d'apprentissage en ligne.
        
        Vous pouvez maintenant explorer nos cours, regarder des vidéos de formation, prendre des quiz et suivre votre progression.
        
        Connectez-vous sur : http://localhost:3000
        
        Bon apprentissage !
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send welcome email to {email}: {str(e)}")
        return False  # Don't raise exception for welcome emails

def send_teacher_pending_email(email: str, name: str):
    """
    Send email to teacher indicating account is pending validation
    
    Args:
        email: Teacher's email address
        name: Teacher's name
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = "Votre inscription professeur est en attente de validation"
        
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Inscription en attente</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    background-color: #f4f4f4;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: white;
                    padding: 40px;
                    border-radius: 12px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    text-align: center;
                    margin-bottom: 30px;
                }}
                .logo {{
                    width: 60px;
                    height: 60px;
                    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
                    border-radius: 12px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 24px;
                    font-weight: bold;
                    margin-bottom: 20px;
                }}
                .title {{
                    color: #1f2937;
                    font-size: 28px;
                    margin-bottom: 10px;
                    font-weight: 600;
                }}
                .subtitle {{
                    color: #6b7280;
                    font-size: 16px;
                }}
                .content {{
                    margin: 30px 0;
                }}
                .status-container {{
                    background: linear-gradient(135deg, #fef3c7, #fed7aa);
                    border: 2px solid #f59e0b;
                    border-radius: 12px;
                    padding: 20px;
                    margin: 20px 0;
                    text-align: center;
                }}
                .status-icon {{
                    font-size: 48px;
                    margin-bottom: 15px;
                }}
                .status-text {{
                    font-size: 20px;
                    font-weight: 600;
                    color: #92400e;
                    margin-bottom: 10px;
                }}
                .status-description {{
                    color: #b45309;
                    font-size: 14px;
                }}
                .info-box {{
                    background-color: #f0f9ff;
                    border: 1px solid #0ea5e9;
                    border-radius: 8px;
                    padding: 15px;
                    margin: 20px 0;
                }}
                .info-box h3 {{
                    color: #0369a1;
                    margin-top: 0;
                }}
                .next-steps {{
                    background-color: #f8fafc;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 20px 0;
                }}
                .next-steps h3 {{
                    color: #374151;
                    margin-top: 0;
                }}
                .step {{
                    display: flex;
                    align-items: flex-start;
                    margin-bottom: 15px;
                }}
                .step-number {{
                    background-color: #3b82f6;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    font-weight: bold;
                    margin-right: 15px;
                    flex-shrink: 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 40px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <div class="logo">📚</div>
                    <div class="title">Inscription Professeur</div>
                    <div class="subtitle">Plateforme d'apprentissage en ligne</div>
                </div>
                
                <div class="content">
                    <h2>Bonjour {name},</h2>
                    
                    <p>Nous avons bien reçu votre demande d'inscription en tant que <strong>professeur</strong> sur notre plateforme d'apprentissage en ligne.</p>
                    
                    <div class="status-container">
                        <div class="status-icon">⏳</div>
                        <div class="status-text">COMPTE EN ATTENTE DE VALIDATION</div>
                        <div class="status-description">Votre demande est actuellement en cours d'examen par notre équipe d'administration</div>
                    </div>
                    
                    <div class="info-box">
                        <h3>📋 Pourquoi cette étape ?</h3>
                        <p>Afin de garantir la qualité des contenus pédagogiques sur notre plateforme, tous les comptes professeurs doivent être validés manuellement par notre équipe d'administration avant activation.</p>
                    </div>
                    
                    <div class="next-steps">
                        <h3>🚀 Prochaines étapes</h3>
                        <div class="step">
                            <div class="step-number">1</div>
                            <div>Notre équipe examine votre demande d'inscription</div>
                        </div>
                        <div class="step">
                            <div class="step-number">2</div>
                            <div>Vous recevrez un email de confirmation une fois votre compte validé</div>
                        </div>
                        <div class="step">
                            <div class="step-number">3</div>
                            <div>Vous pourrez alors accéder à votre espace professeur et créer vos premiers cours</div>
                        </div>
                    </div>
                    
                    <p><strong>⏱️ Délai habituel :</strong> Les demandes sont généralement traitées sous 24-48 heures ouvrées.</p>
                    
                    <p>Si vous avez des questions ou besoin d'assistance, n'hésitez pas à nous contacter à l'adresse : <a href="mailto:support@plateforme.com">support@plateforme.com</a></p>
                    
                    <p>Merci pour votre patience et bienvenue sur notre plateforme !</p>
                    
                    <p>Cordialement,<br>L'équipe d'administration</p>
                </div>
                
                <div class="footer">
                    © 2025 Plateforme d'apprentissage en ligne
                </div>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Bonjour {name},
        
        Nous avons bien reçu votre demande d'inscription en tant que professeur sur notre plateforme d'apprentissage en ligne.
        
        STATUT : COMPTE EN ATTENTE DE VALIDATION
        
        Votre demande est actuellement en cours d'examen par notre équipe d'administration.
        
        Pourquoi cette étape ?
        Afin de garantir la qualité des contenus pédagogiques sur notre plateforme, tous les comptes professeurs doivent être validés manuellement par notre équipe d'administration avant activation.
        
        Prochaines étapes :
        1. Notre équipe examine votre demande d'inscription
        2. Vous recevrez un email de confirmation une fois votre compte validé
        3. Vous pourrez alors accéder à votre espace professeur et créer vos premiers cours
        
        Délai habituel : Les demandes sont généralement traitées sous 24-48 heures ouvrées.
        
        Si vous avez des questions : support@plateforme.com
        
        Merci pour votre patience et bienvenue sur notre plateforme !
        
        L'équipe d'administration
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send teacher pending email to {email}: {str(e)}")
        return False  # Don't raise exception for teacher pending emails

def send_teacher_approved_email(email: str, name: str):
    """
    Send email to teacher indicating account has been approved
    
    Args:
        email: Teacher's email address
        name: Teacher's name
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = "🎉 Votre compte professeur a été validé !"
        
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Compte validé</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    background-color: #f4f4f4;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: white;
                    padding: 40px;
                    border-radius: 12px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    text-align: center;
                    margin-bottom: 30px;
                }}
                .logo {{
                    width: 60px;
                    height: 60px;
                    background: linear-gradient(135deg, #10b981, #059669);
                    border-radius: 12px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 24px;
                    font-weight: bold;
                    margin-bottom: 20px;
                }}
                .title {{
                    color: #1f2937;
                    font-size: 28px;
                    margin-bottom: 10px;
                    font-weight: 600;
                }}
                .subtitle {{
                    color: #6b7280;
                    font-size: 16px;
                }}
                .content {{
                    margin: 30px 0;
                }}
                .success-container {{
                    background: linear-gradient(135deg, #d1fae5, #a7f3d0);
                    border: 2px solid #10b981;
                    border-radius: 12px;
                    padding: 20px;
                    margin: 20px 0;
                    text-align: center;
                }}
                .success-icon {{
                    font-size: 48px;
                    margin-bottom: 15px;
                }}
                .success-text {{
                    font-size: 20px;
                    font-weight: 600;
                    color: #065f46;
                    margin-bottom: 10px;
                }}
                .success-description {{
                    color: #047857;
                    font-size: 14px;
                }}
                .cta-container {{
                    text-align: center;
                    margin: 30px 0;
                }}
                .cta-button {{
                    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
                    color: white;
                    text-decoration: none;
                    padding: 15px 30px;
                    border-radius: 8px;
                    font-weight: 600;
                    font-size: 16px;
                    display: inline-block;
                    transition: all 0.3s ease;
                }}
                .features {{
                    background-color: #f8fafc;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 20px 0;
                }}
                .features h3 {{
                    color: #374151;
                    margin-top: 0;
                }}
                .feature {{
                    display: flex;
                    align-items: center;
                    margin-bottom: 15px;
                }}
                .feature-icon {{
                    background-color: #3b82f6;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    margin-right: 15px;
                    flex-shrink: 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 40px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <div class="logo">✅</div>
                    <div class="title">Compte Validé</div>
                    <div class="subtitle">Plateforme d'apprentissage en ligne</div>
                </div>
                
                <div class="content">
                    <h2>Félicitations {name} ! 🎉</h2>
                    
                    <div class="success-container">
                        <div class="success-icon">🎓</div>
                        <div class="success-text">COMPTE PROFESSEUR ACTIVÉ</div>
                        <div class="success-description">Votre compte a été validé avec succès par notre équipe d'administration</div>
                    </div>
                    
                    <p>Nous sommes ravis de vous accueillir officiellement en tant que <strong>professeur</strong> sur notre plateforme d'apprentissage en ligne !</p>
                    
                    <div class="cta-container">
                        <a href="http://localhost:3000" class="cta-button">🚀 Accéder à mon espace professeur</a>
                    </div>
                    
                    <div class="features">
                        <h3>🌟 Vos nouvelles fonctionnalités</h3>
                        <div class="feature">
                            <div class="feature-icon">📚</div>
                            <div>Créer et gérer vos cours en ligne</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">🎥</div>
                            <div>Télécharger des vidéos et contenus multimédias</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">❓</div>
                            <div>Créer des quiz et évaluations interactives</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">👥</div>
                            <div>Suivre la progression de vos étudiants</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">💬</div>
                            <div>Interagir avec vos étudiants via les commentaires</div>
                        </div>
                    </div>
                    
                    <p>Vous pouvez maintenant vous connecter à votre espace professeur et commencer à créer vos premiers contenus pédagogiques.</p>
                    
                    <p>Si vous avez des questions ou besoin d'assistance pour débuter, n'hésitez pas à nous contacter à l'adresse : <a href="mailto:support@plateforme.com">support@plateforme.com</a></p>
                    
                    <p>Bonne création et bienvenue dans l'équipe pédagogique !</p>
                    
                    <p>Cordialement,<br>L'équipe d'administration</p>
                </div>
                
                <div class="footer">
                    © 2025 Plateforme d'apprentissage en ligne
                </div>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Félicitations {name} !
        
        COMPTE PROFESSEUR ACTIVÉ
        
        Votre compte a été validé avec succès par notre équipe d'administration.
        
        Nous sommes ravis de vous accueillir officiellement en tant que professeur sur notre plateforme d'apprentissage en ligne !
        
        Vos nouvelles fonctionnalités :
        - Créer et gérer vos cours en ligne
        - Télécharger des vidéos et contenus multimédias
        - Créer des quiz et évaluations interactives
        - Suivre la progression de vos étudiants
        - Interagir avec vos étudiants via les commentaires
        
        Connectez-vous maintenant : http://localhost:3000
        
        Si vous avez des questions : support@plateforme.com
        
        Bonne création et bienvenue dans l'équipe pédagogique !
        
        L'équipe d'administration
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send teacher approved email to {email}: {str(e)}")
        return False  # Don't raise exception for teacher approved emails

def send_teacher_rejected_email(email: str, name: str, reason: str = ""):
    """
    Send email to teacher indicating account has been rejected
    
    Args:
        email: Teacher's email address
        name: Teacher's name
        reason: Optional reason for rejection
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = "Votre demande d'inscription professeur"
        
        reason_html = f"""
        <div class="reason-box">
            <h3>📝 Motif du refus</h3>
            <p>{reason}</p>
        </div>
        """ if reason else ""
        
        reason_plain = f"""
        Motif du refus : {reason}
        """ if reason else ""
        
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Demande d'inscription</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    background-color: #f4f4f4;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: white;
                    padding: 40px;
                    border-radius: 12px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    text-align: center;
                    margin-bottom: 30px;
                }}
                .logo {{
                    width: 60px;
                    height: 60px;
                    background: linear-gradient(135deg, #ef4444, #dc2626);
                    border-radius: 12px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 24px;
                    font-weight: bold;
                    margin-bottom: 20px;
                }}
                .title {{
                    color: #1f2937;
                    font-size: 28px;
                    margin-bottom: 10px;
                    font-weight: 600;
                }}
                .subtitle {{
                    color: #6b7280;
                    font-size: 16px;
                }}
                .content {{
                    margin: 30px 0;
                }}
                .rejection-container {{
                    background: linear-gradient(135deg, #fef2f2, #fecaca);
                    border: 2px solid #ef4444;
                    border-radius: 12px;
                    padding: 20px;
                    margin: 20px 0;
                    text-align: center;
                }}
                .rejection-icon {{
                    font-size: 48px;
                    margin-bottom: 15px;
                }}
                .rejection-text {{
                    font-size: 20px;
                    font-weight: 600;
                    color: #991b1b;
                    margin-bottom: 10px;
                }}
                .rejection-description {{
                    color: #dc2626;
                    font-size: 14px;
                }}
                .reason-box {{
                    background-color: #fef3c7;
                    border: 1px solid #f59e0b;
                    border-radius: 8px;
                    padding: 15px;
                    margin: 20px 0;
                }}
                .reason-box h3 {{
                    color: #92400e;
                    margin-top: 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 40px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <div class="logo">❌</div>
                    <div class="title">Demande d'inscription</div>
                    <div class="subtitle">Plateforme d'apprentissage en ligne</div>
                </div>
                
                <div class="content">
                    <h2>Bonjour {name},</h2>
                    
                    <div class="rejection-container">
                        <div class="rejection-icon">😔</div>
                        <div class="rejection-text">DEMANDE NON APPROUVÉE</div>
                        <div class="rejection-description">Votre demande d'inscription en tant que professeur n'a pas pu être approuvée</div>
                    </div>
                    
                    <p>Nous vous remercions pour votre intérêt à rejoindre notre plateforme d'apprentissage en ligne en tant que professeur.</p>
                    
                    <p>Après examen de votre demande, notre équipe d'administration n'a pas pu approuver votre inscription pour le moment.</p>
                    
                    {reason_html}
                    
                    <p>Vous pouvez toujours créer un compte étudiant pour accéder aux contenus pédagogiques disponibles sur notre plateforme.</p>
                    
                    <p>Si vous souhaitez obtenir plus d'informations ou si vous pensez qu'il y a eu une erreur, n'hésitez pas à nous contacter à l'adresse : <a href="mailto:support@plateforme.com">support@plateforme.com</a></p>
                    
                    <p>Cordialement,<br>L'équipe d'administration</p>
                </div>
                
                <div class="footer">
                    © 2025 Plateforme d'apprentissage en ligne
                </div>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Bonjour {name},
        
        DEMANDE NON APPROUVÉE
        
        Votre demande d'inscription en tant que professeur n'a pas pu être approuvée.
        
        Nous vous remercions pour votre intérêt à rejoindre notre plateforme d'apprentissage en ligne en tant que professeur.
        
        Après examen de votre demande, notre équipe d'administration n'a pas pu approuver votre inscription pour le moment.
        
        {reason_plain}
        
        Vous pouvez toujours créer un compte étudiant pour accéder aux contenus pédagogiques disponibles sur notre plateforme.
        
        Si vous souhaitez obtenir plus d'informations : support@plateforme.com
        
        Cordialement,
        L'équipe d'administration
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send teacher rejected email to {email}: {str(e)}")
        return False  # Don't raise exception for teacher rejected emails

def send_purchase_approved_email(email: str, name: str, course_title: str, chapter_title: str = None, amount: float = 0.0, purchase_type: str = "full_course"):
    """
    Send email confirmation when a purchase is approved
    
    Args:
        email: Student's email address
        name: Student's name
        course_title: Course title
        chapter_title: Chapter title (if applicable)
        amount: Purchase amount
        purchase_type: Type of purchase ('chapter' or 'full_course')
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = f"✅ Paiement approuvé - Accès débloqué pour {course_title}"
        
        purchase_description = ""
        if purchase_type == "full_course":
            purchase_description = f"Formation complète : {course_title}"
        else:
            purchase_description = f"Chapitre : {chapter_title or 'Chapitre spécifique'}"
            purchase_description += f" (Formation : {course_title})"
        
        html_content = f"""
        <!DOCTYPE html>
        <html lang="fr">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Paiement approuvé</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    background-color: #f4f4f4;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: white;
                    padding: 40px;
                    border-radius: 12px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    text-align: center;
                    margin-bottom: 30px;
                }}
                .logo {{
                    width: 80px;
                    height: 80px;
                    background: linear-gradient(135deg, #10b981, #059669);
                    border-radius: 50%;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 36px;
                    font-weight: bold;
                    margin-bottom: 20px;
                }}
                .title {{
                    color: #1f2937;
                    font-size: 28px;
                    margin-bottom: 10px;
                    font-weight: 600;
                }}
                .subtitle {{
                    color: #6b7280;
                    font-size: 16px;
                }}
                .content {{
                    margin: 30px 0;
                }}
                .success-container {{
                    background: linear-gradient(135deg, #d1fae5, #a7f3d0);
                    border: 2px solid #10b981;
                    border-radius: 12px;
                    padding: 25px;
                    margin: 25px 0;
                    text-align: center;
                }}
                .success-icon {{
                    font-size: 48px;
                    margin-bottom: 15px;
                }}
                .success-text {{
                    font-size: 24px;
                    font-weight: 600;
                    color: #065f46;
                    margin-bottom: 10px;
                }}
                .success-description {{
                    color: #047857;
                    font-size: 16px;
                }}
                .purchase-details {{
                    background-color: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 25px 0;
                }}
                .purchase-details h3 {{
                    color: #374151;
                    margin-top: 0;
                    font-size: 18px;
                }}
                .detail-row {{
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 8px 0;
                    border-bottom: 1px solid #e5e7eb;
                }}
                .detail-row:last-child {{
                    border-bottom: none;
                    font-weight: 600;
                    font-size: 18px;
                    color: #10b981;
                }}
                .detail-row .label {{
                    color: #6b7280;
                }}
                .detail-row .value {{
                    color: #374151;
                    font-weight: 500;
                }}
                .cta-container {{
                    text-align: center;
                    margin: 30px 0;
                }}
                .cta-button {{
                    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
                    color: white;
                    text-decoration: none;
                    padding: 15px 30px;
                    border-radius: 8px;
                    font-weight: 600;
                    font-size: 16px;
                    display: inline-block;
                    transition: all 0.3s ease;
                }}
                .features {{
                    background-color: #f0f9ff;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 25px 0;
                }}
                .features h3 {{
                    color: #374151;
                    margin-top: 0;
                }}
                .feature {{
                    display: flex;
                    align-items: center;
                    margin-bottom: 12px;
                }}
                .feature-icon {{
                    background-color: #3b82f6;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    margin-right: 15px;
                    flex-shrink: 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 40px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <div class="logo">✅</div>
                    <div class="title">Paiement Approuvé</div>
                    <div class="subtitle">PERFECT TRAINING - Plateforme d'apprentissage</div>
                </div>
                
                <div class="content">
                    <h2>Félicitations {name} ! 🎉</h2>
                    
                    <div class="success-container">
                        <div class="success-icon">💳</div>
                        <div class="success-text">PAIEMENT CONFIRMÉ</div>
                        <div class="success-description">Votre paiement a été validé avec succès par notre équipe</div>
                    </div>
                    
                    <p>Nous sommes ravis de vous confirmer que votre paiement a été approuvé et que votre accès a été débloqué !</p>
                    
                    <div class="purchase-details">
                        <h3>📋 Détails de votre achat</h3>
                        <div class="detail-row">
                            <span class="label">Formation :</span>
                            <span class="value">{course_title}</span>
                        </div>
                        {f'''<div class="detail-row">
                            <span class="label">Chapitre :</span>
                            <span class="value">{chapter_title}</span>
                        </div>''' if chapter_title else ''}
                        <div class="detail-row">
                            <span class="label">Type d'achat :</span>
                            <span class="value">{'Formation complète' if purchase_type == 'full_course' else 'Chapitre individuel'}</span>
                        </div>
                        <div class="detail-row">
                            <span class="label">Montant payé :</span>
                            <span class="value">${amount}</span>
                        </div>
                    </div>
                    
                    <div class="cta-container">
                        <a href="http://localhost:3000" class="cta-button">🚀 Accéder à mon contenu</a>
                    </div>
                    
                    <div class="features">
                        <h3>🌟 Ce que vous pouvez maintenant faire</h3>
                        <div class="feature">
                            <div class="feature-icon">🎥</div>
                            <div>Regarder toutes les vidéos de formation</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">📝</div>
                            <div>Accéder aux quiz et exercices</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">💬</div>
                            <div>Participer aux discussions et commentaires</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">📊</div>
                            <div>Suivre votre progression d'apprentissage</div>
                        </div>
                        <div class="feature">
                            <div class="feature-icon">📱</div>
                            <div>Accès illimité depuis tous vos appareils</div>
                        </div>
                    </div>
                    
                    <p>Vous pouvez maintenant vous connecter à votre compte et profiter pleinement de votre contenu débloqué.</p>
                    
                    <p>Si vous avez des questions ou besoin d'assistance, n'hésitez pas à nous contacter à l'adresse : <a href="mailto:support@perfecttraining.com">support@perfecttraining.com</a></p>
                    
                    <p>Bon apprentissage et merci pour votre confiance !</p>
                    
                    <p>Cordialement,<br>L'équipe PERFECT TRAINING</p>
                </div>
                
                <div class="footer">
                    © 2025 PERFECT TRAINING - Plateforme d'apprentissage en ligne
                </div>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Félicitations {name} !
        
        PAIEMENT CONFIRMÉ
        
        Votre paiement a été validé avec succès par notre équipe et votre accès a été débloqué !
        
        Détails de votre achat :
        - Formation : {course_title}
        {f'- Chapitre : {chapter_title}' if chapter_title else ''}
        - Type d'achat : {'Formation complète' if purchase_type == 'full_course' else 'Chapitre individuel'}
        - Montant payé : ${amount}
        
        Ce que vous pouvez maintenant faire :
        - Regarder toutes les vidéos de formation
        - Accéder aux quiz et exercices
        - Participer aux discussions et commentaires
        - Suivre votre progression d'apprentissage
        - Accès illimité depuis tous vos appareils
        
        Connectez-vous maintenant : http://localhost:3000
        
        Si vous avez des questions : support@perfecttraining.com
        
        Bon apprentissage et merci pour votre confiance !
        
        L'équipe PERFECT TRAINING
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send purchase approved email to {email}: {str(e)}")
        return False

def send_purchase_rejected_email(email: str, name: str, course_title: str, chapter_title: str = None, amount: float = 0.0, admin_notes: str = "", purchase_type: str = "full_course"):
    """
    Send email notification when a purchase is rejected
    
    Args:
        email: Student's email address
        name: Student's name
        course_title: Course title
        chapter_title: Chapter title (if applicable)
        amount: Purchase amount
        admin_notes: Admin notes explaining rejection
        purchase_type: Type of purchase ('chapter' or 'full_course')
    
    Returns:
        bool: True if email sent successfully
    """
    try:
        subject = f"❌ Paiement non validé - {course_title}"
        
        purchase_description = ""
        if purchase_type == "full_course":
            purchase_description = f"Formation complète : {course_title}"
        else:
            purchase_description = f"Chapitre : {chapter_title or 'Chapitre spécifique'}"
            purchase_description += f" (Formation : {course_title})"
        
        admin_notes_html = f"""
        <div class="notes-box">
            <h3>📝 Notes de l'administrateur</h3>
            <p style="font-style: italic; color: #6b7280;">{admin_notes}</p>
        </div>
        """ if admin_notes else ""
        
        admin_notes_plain = f"""
        Notes de l'administrateur : {admin_notes}
        """ if admin_notes else ""
        
        html_content = f"""
        <!DOCTYPE html>
        <html lang="fr">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Paiement non validé</title>
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    background-color: #f4f4f4;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: white;
                    padding: 40px;
                    border-radius: 12px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }}
                .header {{
                    text-align: center;
                    margin-bottom: 30px;
                }}
                .logo {{
                    width: 80px;
                    height: 80px;
                    background: linear-gradient(135deg, #ef4444, #dc2626);
                    border-radius: 50%;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 36px;
                    font-weight: bold;
                    margin-bottom: 20px;
                }}
                .title {{
                    color: #1f2937;
                    font-size: 28px;
                    margin-bottom: 10px;
                    font-weight: 600;
                }}
                .subtitle {{
                    color: #6b7280;
                    font-size: 16px;
                }}
                .content {{
                    margin: 30px 0;
                }}
                .rejection-container {{
                    background: linear-gradient(135deg, #fef2f2, #fecaca);
                    border: 2px solid #ef4444;
                    border-radius: 12px;
                    padding: 25px;
                    margin: 25px 0;
                    text-align: center;
                }}
                .rejection-icon {{
                    font-size: 48px;
                    margin-bottom: 15px;
                }}
                .rejection-text {{
                    font-size: 24px;
                    font-weight: 600;
                    color: #991b1b;
                    margin-bottom: 10px;
                }}
                .rejection-description {{
                    color: #dc2626;
                    font-size: 16px;
                }}
                .purchase-details {{
                    background-color: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 25px 0;
                }}
                .purchase-details h3 {{
                    color: #374151;
                    margin-top: 0;
                    font-size: 18px;
                }}
                .detail-row {{
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 8px 0;
                    border-bottom: 1px solid #e5e7eb;
                }}
                .detail-row:last-child {{
                    border-bottom: none;
                    font-weight: 600;
                    font-size: 18px;
                    color: #ef4444;
                }}
                .detail-row .label {{
                    color: #6b7280;
                }}
                .detail-row .value {{
                    color: #374151;
                    font-weight: 500;
                }}
                .notes-box {{
                    background-color: #fef3c7;
                    border: 1px solid #f59e0b;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 25px 0;
                }}
                .notes-box h3 {{
                    color: #92400e;
                    margin-top: 0;
                }}
                .actions-container {{
                    background-color: #f0f9ff;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 25px 0;
                }}
                .actions-container h3 {{
                    color: #374151;
                    margin-top: 0;
                }}
                .action {{
                    display: flex;
                    align-items: center;
                    margin-bottom: 12px;
                }}
                .action-icon {{
                    background-color: #3b82f6;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    margin-right: 15px;
                    flex-shrink: 0;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 40px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #6b7280;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <div class="logo">❌</div>
                    <div class="title">Paiement Non Validé</div>
                    <div class="subtitle">PERFECT TRAINING - Plateforme d'apprentissage</div>
                </div>
                
                <div class="content">
                    <h2>Bonjour {name},</h2>
                    
                    <div class="rejection-container">
                        <div class="rejection-icon">😔</div>
                        <div class="rejection-text">PAIEMENT NON APPROUVÉ</div>
                        <div class="rejection-description">Votre demande de paiement n'a pas pu être validée</div>
                    </div>
                    
                    <p>Nous vous remercions pour votre intérêt pour nos contenus de formation.</p>
                    
                    <p>Après examen de votre demande de paiement, notre équipe d'administration n'a pas pu valider votre transaction pour les raisons suivantes :</p>
                    
                    <div class="purchase-details">
                        <h3>📋 Détails de la demande</h3>
                        <div class="detail-row">
                            <span class="label">Formation :</span>
                            <span class="value">{course_title}</span>
                        </div>
                        {f'''<div class="detail-row">
                            <span class="label">Chapitre :</span>
                            <span class="value">{chapter_title}</span>
                        </div>''' if chapter_title else ''}
                        <div class="detail-row">
                            <span class="label">Type d'achat :</span>
                            <span class="value">{'Formation complète' if purchase_type == 'full_course' else 'Chapitre individuel'}</span>
                        </div>
                        <div class="detail-row">
                            <span class="label">Montant :</span>
                            <span class="value">${amount}</span>
                        </div>
                    </div>
                    
                    {admin_notes_html}
                    
                    <div class="actions-container">
                        <h3>🔄 Que faire maintenant ?</h3>
                        <div class="action">
                            <div class="action-icon">1</div>
                            <div>Vérifiez les détails de votre paiement et corrigez si nécessaire</div>
                        </div>
                        <div class="action">
                            <div class="action-icon">2</div>
                            <div>Soumettez une nouvelle demande avec les informations correctes</div>
                        </div>
                        <div class="action">
                            <div class="action-icon">3</div>
                            <div>Contactez notre support si vous avez des questions</div>
                        </div>
                    </div>
                    
                    <p>Vous pouvez soumettre une nouvelle demande de paiement à tout moment en vous connectant à votre compte.</p>
                    
                    <p>Si vous pensez qu'il y a eu une erreur ou si vous avez des questions, n'hésitez pas à nous contacter à l'adresse : <a href="mailto:support@perfecttraining.com">support@perfecttraining.com</a></p>
                    
                    <p>Nous restons à votre disposition pour vous accompagner dans votre parcours d'apprentissage.</p>
                    
                    <p>Cordialement,<br>L'équipe PERFECT TRAINING</p>
                </div>
                
                <div class="footer">
                    © 2025 PERFECT TRAINING - Plateforme d'apprentissage en ligne
                </div>
            </div>
        </body>
        </html>
        """
        
        plain_content = f"""
        Bonjour {name},
        
        PAIEMENT NON APPROUVÉ
        
        Votre demande de paiement n'a pas pu être validée.
        
        Détails de la demande :
        - Formation : {course_title}
        {f'- Chapitre : {chapter_title}' if chapter_title else ''}
        - Type d'achat : {'Formation complète' if purchase_type == 'full_course' else 'Chapitre individuel'}
        - Montant : ${amount}
        
        {admin_notes_plain}
        
        Que faire maintenant ?
        1. Vérifiez les détails de votre paiement et corrigez si nécessaire
        2. Soumettez une nouvelle demande avec les informations correctes
        3. Contactez notre support si vous avez des questions
        
        Si vous pensez qu'il y a eu une erreur : support@perfecttraining.com
        
        Nous restons à votre disposition pour vous accompagner dans votre parcours d'apprentissage.
        
        Cordialement,
        L'équipe PERFECT TRAINING
        """
        
        return send_email(email, subject, html_content, plain_content)
        
    except Exception as e:
        logger.error(f"Failed to send purchase rejected email to {email}: {str(e)}")
        return False