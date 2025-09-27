import React, { useState, useEffect, useContext, createContext } from "react";
import "./App.css";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Auth Context
const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(() => {
    const savedToken = localStorage.getItem('token');
    console.log('AuthProvider init - token from localStorage:', savedToken ? 'Found' : 'Not found');
    return savedToken;
  });

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      fetchCurrentUser();
    } else {
      setLoading(false);
    }
  }, [token]);

  const fetchCurrentUser = async () => {
    try {
      console.log('Fetching current user...');
      const response = await axios.get(`${API}/me`);
      console.log('Current user fetched successfully:', response.data);
      setUser(response.data);
    } catch (error) {
      console.error('Failed to fetch current user:', error);
      console.error('Error status:', error.response?.status);
      console.error('Error data:', error.response?.data);
      
      if (error.response?.status === 401) {
        console.log('401 error, logging out');
        logout();
      } else {
        // Don't logout for other errors
        console.warn('Non-auth error fetching user, keeping session');
      }
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    try {
      console.log('Login attempt for:', email);
      const response = await axios.post(`${API}/login`, { email, password });
      const { access_token, user: userData } = response.data;
      
      console.log('Login successful, token received:', access_token ? 'Yes' : 'No');
      console.log('User data:', userData);
      
      localStorage.setItem('token', access_token);
      setToken(access_token);
      setUser(userData);
      axios.defaults.headers.common['Authorization'] = `Bearer ${access_token}`;
      
      // Verify token was saved
      const savedToken = localStorage.getItem('token');
      console.log('Token saved to localStorage:', savedToken ? 'Yes' : 'No');
      
      return { success: true };
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: error.response?.data?.detail || 'Login failed' };
    }
  };

  const register = async (userData) => {
    try {
      const response = await axios.post(`${API}/register`, userData);
      return { success: true, user: response.data };
    } catch (error) {
      // Gestion spéciale pour les conflits de rôles (code 409)
      if (error.response?.status === 409) {
        return { 
          success: false, 
          conflict: true,
          conflictData: error.response.data.detail,
          error: 'Conflict detected' 
        };
      }
      return { success: false, error: error.response?.data?.detail || 'Registration failed' };
    }
  };

  const addRole = async (email, password, role) => {
    try {
      const response = await axios.post(`${API}/add-role`, { email, password, role });
      return { success: true, user: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to add role' };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    delete axios.defaults.headers.common['Authorization'];
  };

  const value = {
    user,
    login,
    register,
    addRole,
    logout,
    loading
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// Components
const LoginPage = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    first_name: '',
    role: 'student'
  });
  const [message, setMessage] = useState('');
  const [showAddRoleModal, setShowAddRoleModal] = useState(false);
  const [conflictData, setConflictData] = useState(null);
  const { login, register, addRole } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');

    if (isLogin) {
      console.log('Attempting login...');
      const result = await login(formData.email, formData.password);
      if (result.success) {
        console.log('Login successful, navigating to dashboard');
        navigate('/dashboard', { replace: true });
      } else {
        console.log('Login failed:', result.error);
        setMessage(result.error);
      }
    } else {
      const result = await register(formData);
      if (result.success) {
        setMessage('Inscription réussie ! Veuillez vous connecter.');
        setIsLogin(true);
        setFormData({ email: '', password: '', name: '', first_name: '', role: 'student' });
      } else if (result.conflict) {
        // Gérer le conflit de rôles
        setConflictData(result.conflictData);
        setShowAddRoleModal(true);
      } else {
        setMessage(result.error);
      }
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex">
      {/* Partie gauche - Formulaire */}
      <div className="flex-1 flex items-center justify-center p-4 lg:p-8">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md relative">
          {/* Logo PERFECT TRAINING */}
          <div className="text-center mb-8">
            <div className="mb-6">
              <h1 className="text-4xl font-bold mb-2">
                <span className="text-slate-800">PERFECT</span>
                <span className="text-orange-500"> TRAINING</span>
              </h1>
              <div className="w-16 h-1 bg-gradient-to-r from-slate-800 to-orange-500 mx-auto rounded-full"></div>
            </div>
            
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              {isLogin ? 'Connexion' : 'Inscription'}
            </h2>
            <p className="text-gray-600">
              {isLogin ? 'Accédez à votre plateforme d\'apprentissage' : 'Créez votre compte'}
            </p>
          </div>

          {message && (
            <div className={`mb-4 p-3 rounded-lg ${
              message.includes('successful') ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {!isLogin && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Nom de famille
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition duration-200"
                  required
                  placeholder="Votre nom de famille"
                />
              </div>
            )}

            {!isLogin && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Prénom
                </label>
                <input
                  type="text"
                  value={formData.first_name || ''}
                  onChange={(e) => setFormData({...formData, first_name: e.target.value})}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition duration-200"
                  required
                  placeholder="Votre prénom"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Email
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition duration-200"
                required
                placeholder="votre@email.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Mot de passe
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                  className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition duration-200"
                  required
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700 transition duration-200"
                  title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L8.05 8.05m1.828 1.828L12 12m0 0l2.122 2.122M12 12l2.122-2.122m2.122 2.122L18.95 18.95M9.878 9.878l1.122 1.122" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {!isLogin && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Rôle
                </label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({...formData, role: e.target.value})}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition duration-200"
                >
                  <option value="student">Étudiant</option>
                  <option value="teacher">Professeur</option>
                </select>
                
                {formData.role === 'teacher' && (
                  <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <div className="flex items-center">
                      <span className="text-yellow-600 mr-2">⏳</span>
                      <div>
                        <p className="text-sm font-medium text-yellow-800">
                          Validation requise
                        </p>
                        <p className="text-sm text-yellow-700">
                          Les comptes professeurs doivent être validés par un administrateur avant activation. 
                          Vous recevrez un email de confirmation une fois votre compte approuvé.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white py-3 px-4 rounded-lg transition duration-200 font-semibold text-lg shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
            >
              {isLogin ? 'Connexion' : 'S\'inscrire'}
            </button>
          </form>

          <div className="mt-6 text-center space-y-3">
            <button
              onClick={() => setIsLogin(!isLogin)}
              className="text-slate-700 hover:text-slate-900 font-medium transition duration-200"
            >
              {isLogin ? 'Créer un compte' : 'J\'ai déjà un compte'}
            </button>
            
            {isLogin && (
              <div>
                <button
                  onClick={() => setShowForgotPassword(true)}
                  className="text-blue-500 hover:text-blue-700 font-medium transition duration-200"
                >
                  Mot de passe oublié ?
                </button>
              </div>
            )}
          </div>

          {/* Pied de page */}
          <div className="mt-8 pt-6 border-t border-gray-200 text-center">
            <p className="text-xs text-gray-500 mb-1">
              Un service de <span className="font-semibold">PERFECT TRAINING</span> – ©2025 Tous droits réservés
            </p>
            <p className="text-xs text-gray-400">
              Plateforme de formation en ligne – Apprenez à votre rythme
            </p>
          </div>
        </div>
      </div>

      {/* Partie droite - Image avec fond coloré */}
      <div className="hidden lg:flex flex-1 bg-gradient-to-br from-teal-400 to-teal-600 items-center justify-center p-8">
        <div className="text-center">
          <img 
            src="https://customer-assets.emergentagent.com/job_learn-platform-12/artifacts/djv8jfrt_Untitled%20design%20%282%29.png"
            alt="Personne souriante avec ordinateur portable" 
            className="max-w-full h-auto rounded-2xl shadow-2xl mb-6 transform hover:scale-105 transition duration-300"
            style={{ maxHeight: '500px' }}
          />
          <div className="text-white">
            <h3 className="text-2xl font-bold mb-2">Rejoignez PERFECT TRAINING</h3>
            <p className="text-teal-100 text-lg">
              Votre succès commence ici. Apprenez, grandissez, excellez.
            </p>
          </div>
        </div>
      </div>

      {/* Modal Mot de passe oublié */}
      {showForgotPassword && (
        <ForgotPasswordModal 
          onClose={() => setShowForgotPassword(false)}
        />
      )}

      {/* Modal Ajout de rôle */}
      {showAddRoleModal && conflictData && (
        <AddRoleModal 
          conflictData={conflictData}
          formData={formData}
          onClose={() => {
            setShowAddRoleModal(false);
            setConflictData(null);
          }}
          onSuccess={() => {
            setShowAddRoleModal(false);
            setConflictData(null);
            setMessage('Nouveau rôle ajouté avec succès ! Veuillez vous connecter.');
            setIsLogin(true);
          }}
        />
      )}
    </div>
  );
};

// Composant bouton de notifications
const NotificationButton = () => {
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const { user } = useAuth();

  const fetchUnreadCount = async () => {
    try {
      const response = await axios.get(`${API}/notifications/unread-count`);
      setUnreadCount(response.data.unread_count);
    } catch (error) {
      console.error('Failed to fetch unread count:', error);
    }
  };

  const fetchNotifications = async () => {
    try {
      const response = await axios.get(`${API}/notifications`);
      setNotifications(response.data);
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
    }
  };

  const handleNotificationClick = async (notification) => {
    try {
      // Marquer la notification comme lue
      await axios.put(`${API}/notifications/${notification.id}/read`);
      
      // Fermer le menu des notifications
      setShowNotifications(false);
      
      // Rediriger vers l'emplacement approprié
      await redirectToNotificationTarget(notification);
      
      // Actualiser les notifications
      fetchUnreadCount();
      fetchNotifications();
    } catch (error) {
      console.error('Failed to handle notification click:', error);
    }
  };

  const redirectToNotificationTarget = async (notification) => {
    const { type, related_id, related_type } = notification;
    
    try {
      // Selon le type de notification, rediriger vers l'endroit approprié
      switch (type) {
        case 'comment':
        case 'reply':
          await redirectToComment(related_id, related_type);
          break;
        case 'like':
          // Pour les likes, related_id est directement le comment_id, pas le like_id
          await redirectToComment(related_id, related_type);
          break;
        default:
          console.warn('Type de notification non géré:', type);
      }
    } catch (error) {
      console.error('Erreur lors de la redirection:', error);
      alert('Impossible de rediriger vers le contenu. Il se peut qu\'il ait été supprimé.');
    }
  };

  const redirectToComment = async (commentId, relatedType) => {
    try {
      // Récupérer les détails du commentaire pour connaître la leçon
      const commentResponse = await axios.get(`${API}/comments/${commentId}`);
      const comment = commentResponse.data;
      
      if (comment && comment.lesson_id) {
        // Récupérer les détails de la leçon pour connaître le cours et le chapitre
        const lessonResponse = await axios.get(`${API}/lessons/${comment.lesson_id}`);
        const lesson = lessonResponse.data;
        
        if (lesson && lesson.course_id) {
          // Naviguer vers le cours et ouvrir directement la section commentaires
          await navigateToLessonWithComments(lesson.course_id, lesson.chapter_id, lesson.id, commentId);
        }
      }
    } catch (error) {
      console.error('Erreur lors de la redirection vers le commentaire:', error);
      throw error;
    }
  };

  const navigateToLessonWithComments = async (courseId, chapterId, lessonId, commentId = null) => {
    // Cette fonction sera appelée par le composant parent pour effectuer la navigation
    // Nous utiliserons un événement personnalisé pour communiquer avec le composant parent
    const navigationEvent = new CustomEvent('navigateToLesson', {
      detail: {
        courseId,
        chapterId,
        lessonId,
        highlightCommentId: commentId,
        openComments: true
      }
    });
    
    window.dispatchEvent(navigationEvent);
  };

  const markAsRead = async (notificationId) => {
    try {
      await axios.put(`${API}/notifications/${notificationId}/read`);
      fetchUnreadCount();
      fetchNotifications();
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      await axios.put(`${API}/notifications/mark-all-read`);
      fetchUnreadCount();
      fetchNotifications();
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  useEffect(() => {
    fetchUnreadCount();
    // Actualiser le compteur toutes les 30 secondes
    const interval = setInterval(fetchUnreadCount, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (showNotifications) {
      fetchNotifications();
    }
  }, [showNotifications]);

  const toggleNotifications = () => {
    setShowNotifications(!showNotifications);
  };

  return (
    <div className="relative">
      <button
        onClick={toggleNotifications}
        className="relative bg-gradient-to-r from-yellow-400 to-orange-500 hover:from-yellow-500 hover:to-orange-600 text-white px-3 py-2 rounded-xl transition-all duration-200 flex items-center space-x-2 shadow-lg hover:shadow-xl"
      >
        <span>🔔</span>
        {unreadCount > 0 && (
          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-bold">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Menu des notifications */}
      {showNotifications && (
        <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 max-h-96 overflow-hidden">
          <div className="flex justify-between items-center p-4 border-b border-gray-200">
            <h3 className="text-lg font-semibold text-gray-900">Notifications</h3>
            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                className="text-sm text-blue-600 hover:text-blue-800 font-medium"
              >
                Tout marquer comme lu
              </button>
            )}
          </div>
          
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-4 text-center text-gray-500">
                <span className="text-2xl">🔕</span>
                <p className="mt-2">Aucune notification</p>
              </div>
            ) : (
              notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 border-b border-gray-100 hover:bg-gray-50 cursor-pointer transition-colors duration-200 ${
                    !notification.read ? 'bg-blue-50' : ''
                  }`}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <h4 className="text-sm font-medium text-gray-900 mb-1">
                        {notification.title}
                      </h4>
                      <p className="text-sm text-gray-600 mb-1">
                        {notification.message}
                      </p>
                      <p className="text-xs text-gray-500">
                        {new Date(notification.created_at).toLocaleString('fr-FR')}
                      </p>
                    </div>
                    {!notification.read && (
                      <div className="w-2 h-2 bg-blue-500 rounded-full ml-2 mt-1"></div>
                    )}
                  </div>
                  
                  {/* Indicateur visuel du type de notification */}
                  <div className="mt-2 flex items-center space-x-2">
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full">
                      {notification.type === 'comment' && '💬 Commentaire'}
                      {notification.type === 'reply' && '↩️ Réponse'}
                      {notification.type === 'like' && '❤️ Like'}
                    </span>
                    <span className="text-xs text-blue-600 hover:text-blue-800">
                      Cliquer pour voir →
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      
      {/* Overlay pour fermer les notifications */}
      {showNotifications && (
        <div 
          className="fixed inset-0 z-40" 
          onClick={() => setShowNotifications(false)}
        ></div>
      )}
    </div>
  );
};

// Composant CommentItem séparé pour éviter les re-renders
const CommentItem = ({ comment, isReply = false, replyingTo, setReplyingTo, replyContent, setReplyContent, submitComment, toggleLike }) => (
  <div className={`${isReply ? 'ml-8 mt-3' : ''} bg-gray-50 p-4 rounded-lg`} data-comment-id={comment.id}>
    <div className="flex justify-between items-start mb-2">
      <span className="font-medium text-sm text-gray-900">
        {comment.user_name}
      </span>
      <div className="flex items-center space-x-2">
        <span className={`text-xs px-2 py-1 rounded-full ${
          comment.user_role === 'teacher' 
            ? 'bg-blue-100 text-blue-800' 
            : 'bg-gray-100 text-gray-600'
        }`}>
          {comment.user_role === 'teacher' ? 'Professeur' : 'Étudiant'}
        </span>
        <span className="text-xs text-gray-500">
          {new Date(comment.created_at).toLocaleString('fr-FR')}
        </span>
      </div>
    </div>
    
    <p className="text-sm text-gray-700 mb-3">{comment.content}</p>
    
    <div className="flex items-center space-x-4">
      {/* Bouton Like */}
      <button
        onClick={() => toggleLike(comment.id)}
        className={`flex items-center space-x-1 px-2 py-1 rounded-lg transition-all duration-200 ${
          comment.user_liked 
            ? 'bg-red-100 text-red-600 hover:bg-red-200' 
            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
        }`}
      >
        <span>{comment.user_liked ? '❤️' : '👍'}</span>
        <span className="text-xs font-medium">{comment.likes_count || 0}</span>
      </button>
      
      {/* Bouton Répondre */}
      {!isReply && (
        <button
          onClick={() => {
            setReplyingTo(replyingTo === comment.id ? null : comment.id);
            setReplyContent('');
          }}
          className="flex items-center space-x-1 px-2 py-1 rounded-lg bg-blue-100 text-blue-600 hover:bg-blue-200 transition-all duration-200"
        >
          <span>💬</span>
          <span className="text-xs font-medium">Répondre</span>
        </button>
      )}
    </div>

    {/* Zone de réponse */}
    {!isReply && replyingTo === comment.id && (
      <div className="mt-3 pl-4 border-l-2 border-blue-200">
        <textarea
          value={replyContent}
          onChange={(e) => setReplyContent(e.target.value)}
          placeholder="Écrire une réponse..."
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          rows="2"
          autoFocus
        />
        <div className="flex space-x-2 mt-2">
          <button
            onClick={() => submitComment(replyContent, comment.id)}
            className="bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700 transition duration-200 text-xs"
            disabled={!replyContent.trim()}
          >
            Répondre
          </button>
          <button
            onClick={() => {
              setReplyingTo(null);
              setReplyContent('');
            }}
            className="bg-gray-300 text-gray-700 px-3 py-1 rounded-lg hover:bg-gray-400 transition duration-200 text-xs"
          >
            Annuler
          </button>
        </div>
      </div>
    )}

    {/* Affichage des réponses */}
    {comment.replies && comment.replies.length > 0 && (
      <div className="mt-3">
        {comment.replies.map((reply) => (
          <CommentItem 
            key={reply.id} 
            comment={reply} 
            isReply={true} 
            replyingTo={replyingTo}
            setReplyingTo={setReplyingTo}
            replyContent={replyContent}
            setReplyContent={setReplyContent}
            submitComment={submitComment}
            toggleLike={toggleLike}
          />
        ))}
      </div>
    )}
  </div>
);

// Composant de commentaires avancés avec réponses et likes
const AdvancedCommentsSection = ({ lessonId, onClose }) => {
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyContent, setReplyContent] = useState('');

  const fetchComments = async () => {
    try {
      const response = await axios.get(`${API}/lessons/${lessonId}/comments`);
      setComments(response.data);
    } catch (error) {
      console.error('Failed to fetch comments:', error);
    }
  };

  const submitComment = async (content, parentId = null) => {
    if (!content.trim()) return;
    
    try {
      const payload = { content };
      if (parentId) {
        payload.parent_id = parentId;
      }
      
      await axios.post(`${API}/lessons/${lessonId}/comments`, payload);
      
      if (parentId) {
        setReplyContent('');
        setReplyingTo(null);
      } else {
        setNewComment('');
      }
      
      fetchComments();
    } catch (error) {
      console.error('Failed to submit comment:', error);
    }
  };

  const toggleLike = async (commentId) => {
    try {
      const response = await axios.post(`${API}/comments/${commentId}/like`);
      // Mettre à jour le commentaire dans la liste
      setComments(prevComments => 
        updateCommentsLikes(prevComments, commentId, response.data)
      );
    } catch (error) {
      console.error('Failed to toggle like:', error);
    }
  };

  const updateCommentsLikes = (comments, commentId, likeData) => {
    return comments.map(comment => {
      if (comment.id === commentId) {
        return {
          ...comment,
          likes_count: likeData.likes_count,
          user_liked: likeData.liked
        };
      }
      if (comment.replies) {
        return {
          ...comment,
          replies: updateCommentsLikes(comment.replies, commentId, likeData)
        };
      }
      return comment;
    });
  };

  useEffect(() => {
    fetchComments();
  }, [lessonId]);

  return (
    <div className="border-t pt-4 bg-white">
      <div className="flex justify-between items-center mb-4">
        <h5 className="font-medium text-gray-900">Discussion ({comments.length})</h5>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-600 transition-colors duration-200"
        >
          ✕
        </button>
      </div>
      
      {/* Zone de nouveau commentaire */}
      <div className="mb-6">
        <textarea
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          placeholder="Ajouter un commentaire..."
          className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          rows="3"
        />
        <div className="flex justify-end mt-2">
          <button
            onClick={() => submitComment(newComment)}
            className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-4 py-2 rounded-lg transition-all duration-200 text-sm font-medium shadow-lg hover:shadow-xl"
            disabled={!newComment.trim()}
          >
            Publier
          </button>
        </div>
      </div>
      
      {/* Liste des commentaires */}
      <div className="space-y-4 max-h-96 overflow-y-auto">
        {comments.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <span className="text-3xl">💭</span>
            <p className="mt-2">Aucun commentaire pour le moment</p>
            <p className="text-sm">Soyez le premier à commenter !</p>
          </div>
        ) : (
          comments.map((comment) => (
            <CommentItem 
              key={comment.id} 
              comment={comment} 
              replyingTo={replyingTo}
              setReplyingTo={setReplyingTo}
              replyContent={replyContent}
              setReplyContent={setReplyContent}
              submitComment={submitComment}
              toggleLike={toggleLike}
            />
          ))
        )}
      </div>
    </div>
  );
};

const Dashboard = () => {
  const { user, logout } = useAuth();
  const [courses, setCourses] = useState([]);
  const [availableCourses, setAvailableCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [selectedChapter, setSelectedChapter] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [progress, setProgress] = useState([]);
  const [showCreateCourse, setShowCreateCourse] = useState(false);
  const [showCreateChapter, setShowCreateChapter] = useState(false);
  const [showEditChapter, setShowEditChapter] = useState(false);
  const [chapterToEdit, setChapterToEdit] = useState(null);
  const [showCreateLesson, setShowCreateLesson] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showEditCourse, setShowEditCourse] = useState(false);
  const [courseToEdit, setCourseToEdit] = useState(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Freemium states
  const [courseAccess, setCourseAccess] = useState(null);
  const [coursePricing, setCoursePricing] = useState(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purchaseType, setPurchaseType] = useState('chapter'); // 'chapter' or 'full_course'
  const [selectedChapterToPurchase, setSelectedChapterToPurchase] = useState(null);
  const [showPurchaseHistoryModal, setShowPurchaseHistoryModal] = useState(false);

  // PDF Support states
  const [showPDFUploadModal, setShowPDFUploadModal] = useState(false);
  const [selectedLessonForPDF, setSelectedLessonForPDF] = useState(null);
  const [showPDFListModal, setShowPDFListModal] = useState(false);
  const [coursePDFs, setCoursePDFs] = useState(null);
  const [loadingPDFs, setLoadingPDFs] = useState(false);

  // Final Evaluation System states
  const [showQCMCreationModal, setShowQCMCreationModal] = useState(false);
  const [showQCMViewModal, setShowQCMViewModal] = useState(false);
  const [showPracticalExerciseModal, setShowPracticalExerciseModal] = useState(false);
  const [showExerciseSubmissionModal, setShowExerciseSubmissionModal] = useState(false);
  const [showGradingModal, setShowGradingModal] = useState(false);
  const [showEvaluationResultsModal, setShowEvaluationResultsModal] = useState(false);
  const [showFinalStatusModal, setShowFinalStatusModal] = useState(false);
  
  // Evaluation data states
  const [selectedCourseForEvaluation, setSelectedCourseForEvaluation] = useState(null);
  const [qcmEvaluation, setQCMEvaluation] = useState(null);
  const [practicalExercise, setPracticalExercise] = useState(null);
  const [exerciseSubmissions, setExerciseSubmissions] = useState([]);
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [finalEvaluationStatus, setFinalEvaluationStatus] = useState(null);
  const [qcmAttempt, setQCMAttempt] = useState(null);
  const [qcmTimer, setQCMTimer] = useState(null);
  const [loadingEvaluations, setLoadingEvaluations] = useState(false);

  // Live Interactive System states
  const [showLivePage, setShowLivePage] = useState(false);
  const [showCreateLiveModal, setShowCreateLiveModal] = useState(false);
  const [showJoinLiveModal, setShowJoinLiveModal] = useState(false);
  const [showLiveInterface, setShowLiveInterface] = useState(false);
  const [showLiveReplayModal, setShowLiveReplayModal] = useState(false);
  const [showCreatePollModal, setShowCreatePollModal] = useState(false);
  const [currentLiveSessionForPoll, setCurrentLiveSessionForPoll] = useState(null);
  
  // Live data states
  const [liveSessions, setLiveSessions] = useState([]);
  const [currentLiveSession, setCurrentLiveSession] = useState(null);
  const [liveParticipants, setLiveParticipants] = useState([]);
  const [liveChatMessages, setLiveChatMessages] = useState([]);
  const [liveReactions, setLiveReactions] = useState([]);
  const [livePolls, setLivePolls] = useState([]);
  const [liveQAQuestions, setLiveQAQuestions] = useState([]);
  const [liveRecordings, setLiveRecordings] = useState([]);
  const [selectedCourseForLive, setSelectedCourseForLive] = useState(null);
  const [loadingLive, setLoadingLive] = useState(false);
  
  // Live interaction states
  const [isInLive, setIsInLive] = useState(false);
  const [jitsiAPI, setJitsiAPI] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [showPollCreation, setShowPollCreation] = useState(false);
  const [showQAPanel, setShowQAPanel] = useState(false);
  const [selectedPoll, setSelectedPoll] = useState(null);

  // Fonctions utilitaires pour gérer les rôles multiples
  const hasRole = (role) => {
    if (!user) return false;
    // Support à la fois l'ancien format (role) et le nouveau (roles)
    if (user.roles && Array.isArray(user.roles)) {
      return user.roles.includes(role);
    }
    return user.role === role;
  };

  const getRoles = () => {
    if (!user) return [];
    if (user.roles && Array.isArray(user.roles)) {
      return user.roles;
    }
    return user.role ? [user.role] : [];
  };

  const getPrimaryRole = () => {
    const roles = getRoles();
    // Priorité : admin > teacher > student
    if (roles.includes('admin')) return 'admin';
    if (roles.includes('teacher')) return 'teacher';
    return 'student';
  };

  const isStudent = () => hasRole('student');
  const isTeacher = () => hasRole('teacher');
  const isAdmin = () => hasRole('admin');

  useEffect(() => {
    fetchCourses();
    if (user?.role === 'student') {
      fetchAvailableCourses();
    }
  }, [user]);

  // Écouter les événements de navigation des notifications
  useEffect(() => {
    const handleNavigateToLesson = async (event) => {
      const { courseId, chapterId, lessonId, highlightCommentId, openComments } = event.detail;
      
      try {
        // Sélectionner le cours
        const course = availableCourses.find(c => c.id === courseId) || 
                      courses.find(c => c.id === courseId);
        
        if (course) {
          setSelectedCourse(course);
          
          // Charger les chapitres du cours
          const chaptersResponse = await axios.get(`${API}/courses/${courseId}/chapters`);
          const courseChapters = chaptersResponse.data;
          setChapters(courseChapters);
          
          // Sélectionner le chapitre
          const chapter = courseChapters.find(ch => ch.id === chapterId);
          if (chapter) {
            setSelectedChapter(chapter);
            
            // Charger les leçons du chapitre
            const lessonsResponse = await axios.get(`${API}/chapters/${chapterId}/lessons`);
            const chapterLessons = lessonsResponse.data;
            setLessons(chapterLessons);
            
            // Attendre un peu pour que l'interface se mette à jour
            setTimeout(() => {
              // Trouver la leçon et ouvrir automatiquement les commentaires
              const lessonElement = document.querySelector(`[data-lesson-id="${lessonId}"]`);
              if (lessonElement) {
                lessonElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                
                // Si on doit ouvrir les commentaires, déclencher le clic
                if (openComments) {
                  const commentsButton = lessonElement.querySelector('[data-action="toggle-comments"]');
                  if (commentsButton) {
                    commentsButton.click();
                    
                    // Si on doit surligner un commentaire spécifique
                    if (highlightCommentId) {
                      setTimeout(() => {
                        const commentElement = document.querySelector(`[data-comment-id="${highlightCommentId}"]`);
                        if (commentElement) {
                          commentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          commentElement.classList.add('highlight-comment');
                          
                          // Retirer le surlignage après 3 secondes
                          setTimeout(() => {
                            commentElement.classList.remove('highlight-comment');
                          }, 3000);
                        }
                      }, 500);
                    }
                  }
                }
              }
            }, 1000);
          }
        }
      } catch (error) {
        console.error('Erreur lors de la navigation vers la leçon:', error);
        alert('Impossible de naviguer vers le contenu. Il se peut qu\'il ait été supprimé.');
      }
    };

    window.addEventListener('navigateToLesson', handleNavigateToLesson);
    
    return () => {
      window.removeEventListener('navigateToLesson', handleNavigateToLesson);
    };
  }, [availableCourses, courses]);

  const fetchCourses = async () => {
    try {
      const response = await axios.get(`${API}/courses`);
      setCourses(response.data);
    } catch (error) {
      console.error('Failed to fetch courses:', error);
    }
  };

  const fetchAvailableCourses = async () => {
    try {
      const response = await axios.get(`${API}/courses/available`);
      // Filtrer pour ne montrer que les cours créés par des professeurs et où l'étudiant n'est pas encore inscrit
      const allCourses = response.data;
      
      // Récupérer les cours où l'étudiant est déjà inscrit
      const enrolledResponse = await axios.get(`${API}/courses`);
      const enrolledCourseIds = enrolledResponse.data.map(course => course.id);
      
      // Filtrer les formations disponibles pour exclure ceux où l'étudiant est inscrit
      const availableCoursesFiltered = allCourses.filter(course => 
        !enrolledCourseIds.includes(course.id) && course.teacher_id // S'assurer qu'il y a un teacher_id
      );
      
      setAvailableCourses(availableCoursesFiltered);
    } catch (error) {
      console.error('Failed to fetch available courses:', error);
      setAvailableCourses([]);
    }
  };

  const fetchChapters = async (courseId) => {
    try {
      const response = await axios.get(`${API}/courses/${courseId}/chapters`);
      setChapters(response.data);
    } catch (error) {
      console.error('Failed to fetch chapters:', error);
      setChapters([]);
    }
  };

  const fetchLessons = async (chapterId) => {
    try {
      const response = await axios.get(`${API}/chapters/${chapterId}/lessons`);
      setLessons(response.data);
    } catch (error) {
      console.error('Failed to fetch lessons:', error);
      setLessons([]);
    }
  };

  const fetchProgress = async (courseId) => {
    try {
      const response = await axios.get(`${API}/courses/${courseId}/progress`);
      setProgress(response.data);
    } catch (error) {
      console.error('Error fetching progress:', error);
    }
  };

  // Freemium utility functions
  const fetchCourseAccess = async (courseId) => {
    if (!user || user.role !== 'student') return;
    
    try {
      const response = await axios.get(`${API}/courses/${courseId}/access`);
      setCourseAccess(response.data);
    } catch (error) {
      console.error('Error fetching course access:', error);
      setCourseAccess(null);
    }
  };

  const fetchCoursePricing = async (courseId) => {
    if (!user) return;
    
    try {
      const response = await axios.get(`${API}/courses/${courseId}/pricing`);
      setCoursePricing(response.data);
    } catch (error) {
      console.error('Error fetching course pricing:', error);
      setCoursePricing(null);
    }
  };

  const handlePurchaseChapter = (chapter) => {
    setSelectedChapterToPurchase(chapter);
    setPurchaseType('chapter');
    setShowPurchaseModal(true);
  };

  const handlePurchaseFullCourse = () => {
    setSelectedChapterToPurchase(null);
    setPurchaseType('full_course');
    setShowPurchaseModal(true);
  };

  const isChapterAccessible = (chapterId) => {
    if (!courseAccess || user?.role !== 'student') return true;
    return courseAccess.accessible_chapters?.includes(chapterId) || false;
  };

  const isChapterPurchased = (chapterId) => {
    if (!courseAccess || user?.role !== 'student') return true;
    return courseAccess.purchased_chapters?.includes(chapterId) || false;
  };

  const isChapterFree = (chapter, index) => {
    // Premier chapitre toujours gratuit ou explicitement marqué comme gratuit
    return index === 0 || chapter.is_free === true;
  };

  // PDF Support utility functions
  const handlePDFUpload = (lesson) => {
    setSelectedLessonForPDF(lesson);
    setShowPDFUploadModal(true);
  };

  const handleViewCoursePDFs = async (course) => {
    try {
      setLoadingPDFs(true);
      const response = await axios.get(`${API}/courses/${course.id}/pdf-supports`);
      setCoursePDFs(response.data);
      setShowPDFListModal(true);
    } catch (error) {
      console.error('Error fetching course PDFs:', error);
      alert('Erreur lors du chargement des supports PDF');
    } finally {
      setLoadingPDFs(false);
    }
  };

  const handleDownloadPDF = async (lessonId, displayName) => {
    try {
      const response = await axios.get(`${API}/lessons/${lessonId}/pdf-support/download`, {
        responseType: 'blob'
      });
      
      // Créer un lien de téléchargement
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${displayName}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading PDF:', error);
      if (error.response?.status === 402) {
        alert('Accès non autorisé. Vous devez acheter ce chapitre pour télécharger le support PDF.');
      } else {
        alert('Erreur lors du téléchargement du fichier PDF');
      }
    }
  };

  const handleDeletePDF = async (lessonId, displayName) => {
    const confirmDelete = window.confirm(
      `Êtes-vous sûr de vouloir supprimer le support PDF "${displayName}" ?\n\n` +
      `Cette action est irréversible.`
    );
    
    if (!confirmDelete) return;
    
    try {
      await axios.delete(`${API}/lessons/${lessonId}/pdf-support`);
      alert('✅ Support PDF supprimé avec succès');
      
      // Actualiser les données
      if (selectedCourse) {
        await handleViewCoursePDFs(selectedCourse);
      }
    } catch (error) {
      console.error('Error deleting PDF:', error);
      alert('Erreur lors de la suppression du support PDF');
    }
  };

  // Final Evaluation System utility functions
  const fetchQCMEvaluation = async (courseId) => {
    if (!courseId) return;
    
    try {
      setLoadingEvaluations(true);
      const response = await axios.get(`${API}/courses/${courseId}/qcm-evaluation`);
      if (response.data.has_evaluation) {
        setQCMEvaluation(response.data.evaluation);
      } else {
        setQCMEvaluation(null);
      }
    } catch (error) {
      console.error('Error fetching QCM evaluation:', error);
      setQCMEvaluation(null);
    } finally {
      setLoadingEvaluations(false);
    }
  };

  const fetchPracticalExercise = async (courseId) => {
    if (!courseId) return;
    
    try {
      setLoadingEvaluations(true);
      const response = await axios.get(`${API}/courses/${courseId}/practical-exercise`);
      if (response.data.has_exercise) {
        setPracticalExercise(response.data.exercise);
      } else {
        setPracticalExercise(null);
      }
    } catch (error) {
      console.error('Error fetching practical exercise:', error);
      setPracticalExercise(null);
    } finally {
      setLoadingEvaluations(false);
    }
  };

  const fetchFinalEvaluationStatus = async (courseId) => {
    if (!courseId || user?.role !== 'student') return;
    
    try {
      const response = await axios.get(`${API}/final-evaluation-status/${courseId}`);
      setFinalEvaluationStatus(response.data);
    } catch (error) {
      console.error('Error fetching final evaluation status:', error);
      setFinalEvaluationStatus(null);
    }
  };

  const fetchExerciseSubmissions = async (courseId) => {
    if (!courseId || (user?.role !== 'teacher' && user?.role !== 'admin')) return;
    
    try {
      const response = await axios.get(`${API}/courses/${courseId}/exercise-submissions`);
      setExerciseSubmissions(response.data);
    } catch (error) {
      console.error('Error fetching exercise submissions:', error);
      setExerciseSubmissions([]);
    }
  };

  const handleCreateQCM = (course) => {
    setSelectedCourseForEvaluation(course);
    setShowQCMCreationModal(true);
  };

  const handleViewQCM = async (course) => {
    setSelectedCourseForEvaluation(course);
    await fetchQCMEvaluation(course.id);
    setShowQCMViewModal(true);
  };

  const handleCreatePracticalExercise = (course) => {
    setSelectedCourseForEvaluation(course);
    setShowPracticalExerciseModal(true);
  };

  const handleViewPracticalExercise = async (course) => {
    setSelectedCourseForEvaluation(course);
    await fetchPracticalExercise(course.id);
    setShowExerciseSubmissionModal(true);
  };

  const handleViewEvaluationResults = async (course) => {
    setSelectedCourseForEvaluation(course);
    await fetchExerciseSubmissions(course.id);
    setShowGradingModal(true);
  };

  const handleViewFinalStatus = async (course) => {
    setSelectedCourseForEvaluation(course);
    await fetchFinalEvaluationStatus(course.id);
    setShowFinalStatusModal(true);
  };

  const startQCMAttempt = async (evaluationId) => {
    try {
      const response = await axios.post(`${API}/qcm-evaluations/${evaluationId}/start`);
      setQCMAttempt(response.data);
      
      // Initialiser le timer
      const timeLimit = response.data.time_remaining_seconds;
      setQCMTimer(timeLimit);
      
      // Démarrer le décompte
      const timerInterval = setInterval(() => {
        setQCMTimer(prev => {
          if (prev <= 1) {
            clearInterval(timerInterval);
            alert('⏰ Temps écoulé ! L\'évaluation a été automatiquement soumise.');
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      
      return { success: true, attemptId: response.data.attempt_id };
    } catch (error) {
      console.error('Error starting QCM attempt:', error);
      alert('❌ Erreur lors du démarrage de l\'évaluation : ' + (error.response?.data?.detail || error.message));
      return { success: false };
    }
  };

  const submitQCMAnswers = async (attemptId, answers) => {
    try {
      const response = await axios.post(`${API}/qcm-attempts/${attemptId}/submit`, {
        evaluation_id: qcmEvaluation.id,
        answers: answers
      });
      
      // Réinitialiser les états
      setQCMAttempt(null);
      setQCMTimer(null);
      
      return { success: true, result: response.data };
    } catch (error) {
      console.error('Error submitting QCM answers:', error);
      alert('❌ Erreur lors de la soumission : ' + (error.response?.data?.detail || error.message));
      return { success: false };
    }
  };

  const checkCourseCompletion = async (courseId) => {
    try {
      // Vérifier si tous les chapitres sont complétés en regardant le progress
      const response = await axios.get(`${API}/courses/${courseId}/progress`);
      const progress = response.data;
      
      // Récupérer tous les lessons du cours
      const chaptersResponse = await axios.get(`${API}/courses/${courseId}/chapters`);
      const allChapters = chaptersResponse.data;
      
      let totalLessons = 0;
      let completedLessons = 0;
      
      for (const chapter of allChapters) {
        const lessonsResponse = await axios.get(`${API}/chapters/${chapter.id}/lessons`);
        const lessons = lessonsResponse.data;
        totalLessons += lessons.length;
        
        // Compter les leçons complétées pour ce chapitre
        const chapterProgress = progress.filter(p => 
          lessons.some(lesson => lesson.id === p.lesson_id) && p.watched
        );
        completedLessons += chapterProgress.length;
      }
      
      return totalLessons > 0 && completedLessons === totalLessons;
    } catch (error) {
      console.error('Error checking course completion:', error);
      return false;
    }
  };

  const formatTime = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  };

  // Live Interactive System utility functions
  const fetchLiveSessions = async (courseId = null) => {
    try {
      setLoadingLive(true);
      const params = new URLSearchParams();
      if (courseId) params.append('course_id', courseId);
      
      const response = await axios.get(`${API}/live-sessions?${params}`);
      setLiveSessions(response.data);
    } catch (error) {
      console.error('Error fetching live sessions:', error);
      setLiveSessions([]);
    } finally {
      setLoadingLive(false);
    }
  };

  const fetchLiveSession = async (sessionId) => {
    try {
      const response = await axios.get(`${API}/live-sessions/${sessionId}`);
      setCurrentLiveSession(response.data);
      return response.data;
    } catch (error) {
      console.error('Error fetching live session:', error);
      return null;
    }
  };

  const createLiveSession = async (sessionData) => {
    try {
      const response = await axios.post(`${API}/live-sessions`, sessionData);
      await fetchLiveSessions(); // Rafraîchir la liste
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error creating live session:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const joinLiveSession = async (sessionId) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/join`);
      setIsInLive(true);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error joining live session:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const leaveLiveSession = async (sessionId) => {
    try {
      await axios.post(`${API}/live-sessions/${sessionId}/leave`);
      setIsInLive(false);
      setJitsiAPI(null);
      return { success: true };
    } catch (error) {
      console.error('Error leaving live session:', error);
      return { success: false, error: error.message };
    }
  };

  const startLiveSession = async (sessionId) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/start`);
      await fetchLiveSessions(); // Rafraîchir la liste
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error starting live session:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const endLiveSession = async (sessionId) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/end`);
      await fetchLiveSessions(); // Rafraîchir la liste
      setIsInLive(false);
      setJitsiAPI(null);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error ending live session:', error);
      return { success: false, error: error.message };
    }
  };

  // Fonctions de gestion du chat
  const sendChatMessage = async (sessionId, message, isPrivate = false, repliedTo = null) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/chat`, {
        message,
        is_private: isPrivate,
        replied_to: repliedTo
      });
      await fetchChatMessages(sessionId); // Rafraîchir le chat
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error sending chat message:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const fetchChatMessages = async (sessionId) => {
    try {
      const response = await axios.get(`${API}/live-sessions/${sessionId}/chat`);
      setLiveChatMessages(response.data);
    } catch (error) {
      console.error('Error fetching chat messages:', error);
      setLiveChatMessages([]);
    }
  };

  // Fonctions de gestion des réactions
  const sendReaction = async (sessionId, reactionType) => {
    try {
      await axios.post(`${API}/live-sessions/${sessionId}/reactions`, null, {
        params: { reaction_type: reactionType }
      });
      return { success: true };
    } catch (error) {
      console.error('Error sending reaction:', error);
      return { success: false, error: error.message };
    }
  };

  const fetchReactions = async (sessionId) => {
    try {
      const response = await axios.get(`${API}/live-sessions/${sessionId}/reactions`);
      setLiveReactions(response.data);
    } catch (error) {
      console.error('Error fetching reactions:', error);
      setLiveReactions([]);
    }
  };

  // Fonctions de gestion des sondages
  const createPoll = async (sessionId, pollData) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/polls`, pollData);
      await fetchPolls(sessionId); // Rafraîchir les sondages
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error creating poll:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const fetchPolls = async (sessionId) => {
    try {
      const response = await axios.get(`${API}/live-sessions/${sessionId}/polls`);
      setLivePolls(response.data);
    } catch (error) {
      console.error('Error fetching polls:', error);
      setLivePolls([]);
    }
  };

  const respondToPoll = async (sessionId, pollId, responseData) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/polls/${pollId}/respond`, responseData);
      await fetchPolls(sessionId); // Rafraîchir les sondages
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error responding to poll:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  // Fonctions de gestion du Q&A
  const askQuestion = async (sessionId, question) => {
    try {
      const response = await axios.post(`${API}/live-sessions/${sessionId}/qa`, {
        question
      });
      await fetchQAQuestions(sessionId); // Rafraîchir les questions
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error asking question:', error);
      return { success: false, error: error.response?.data?.detail || error.message };
    }
  };

  const fetchQAQuestions = async (sessionId) => {
    try {
      const response = await axios.get(`${API}/live-sessions/${sessionId}/qa`);
      setLiveQAQuestions(response.data);
    } catch (error) {
      console.error('Error fetching Q&A questions:', error);
      setLiveQAQuestions([]);
    }
  };

  // Handlers pour les actions de live
  const handleCreateLive = (course) => {
    setSelectedCourseForLive(course);
    setShowCreateLiveModal(true);
  };

  const handleJoinLive = async (session) => {
    setCurrentLiveSession(session);
    const result = await joinLiveSession(session.id);
    if (result.success) {
      setShowLiveInterface(true);
      // Charger les données initiales
      await Promise.all([
        fetchChatMessages(session.id),
        fetchPolls(session.id),
        fetchQAQuestions(session.id)
      ]);
    } else {
      alert('❌ Erreur: ' + result.error);
    }
  };

  const handleLeaveLive = async () => {
    if (currentLiveSession) {
      const result = await leaveLiveSession(currentLiveSession.id);
      if (result.success) {
        setShowLiveInterface(false);
        setCurrentLiveSession(null);
        setLiveChatMessages([]);
        setLivePolls([]);
        setLiveQAQuestions([]);
      }
    }
  };

  const handleShowLives = () => {
    setShowLivePage(true);
    fetchLiveSessions(); // Charger toutes les sessions
  };

  const enrollInCourse = async (courseId) => {
    try {
      await axios.post(`${API}/courses/${courseId}/enroll`);
      
      // Rafraîchir les deux listes après l'inscription
      await fetchCourses(); // Rafraîchir "Mes inscriptions"
      await fetchAvailableCourses(); // Rafraîchir "Formations disponibles"
      
      // Message de confirmation
      alert('✅ Inscription réussie ! Le cours apparaît maintenant dans "Mes inscriptions".');
    } catch (error) {
      console.error('Failed to enroll in course:', error);
      if (error.response?.status === 400) {
        alert('⚠️ Vous êtes déjà inscrit à ce cours.');
      } else {
        alert('❌ Erreur lors de l\'inscription au cours.');
      }
    }
  };

  const selectCourse = async (course) => {
    setSelectedCourse(course);
    setSelectedChapter(null);
    setLessons([]);
    setProgress([]);
    
    try {
      const chaptersResponse = await axios.get(`${API}/courses/${course.id}/chapters`);
      setChapters(chaptersResponse.data);
      
      // Récupérer les informations freemium pour les étudiants
      if (user?.role === 'student') {
        await fetchCourseAccess(course.id);
        await fetchCoursePricing(course.id);
        await fetchFinalEvaluationStatus(course.id);
      }
      
      // Charger les données d'évaluation pour tous les rôles
      await fetchQCMEvaluation(course.id);
      await fetchPracticalExercise(course.id);
      
      // Pour les professeurs et admins, charger les soumissions
      if (user?.role === 'teacher' || user?.role === 'admin') {
        await fetchExerciseSubmissions(course.id);
      }
      
      await fetchProgress(course.id);
    } catch (error) {
      console.error('Error loading course details:', error);
      setChapters([]);
    }
  };

  const selectChapter = (chapter) => {
    setSelectedChapter(chapter);
    fetchLessons(chapter.id); // Charger les cours du chapitre
  };

  const handleEditCourse = (course) => {
    setCourseToEdit(course);
    setShowEditCourse(true);
  };

  // If user is admin, show AdminDashboard
  if (user?.role === 'admin') {
    return <AdminDashboard user={user} />;
  }

  // Lives Page Component (Simplified)
  const LivesPage = () => {
    const [localLiveSessions, setLocalLiveSessions] = useState([]);
    const [localLoading, setLocalLoading] = useState(false);

    useEffect(() => {
      const loadSessions = async () => {
        try {
          setLocalLoading(true);
          const response = await axios.get(`${API}/live-sessions`);
          setLocalLiveSessions(response.data);
        } catch (error) {
          console.error('Error loading live sessions:', error);
        } finally {
          setLocalLoading(false);
        }
      };
      loadSessions();
    }, []);

    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Header Lives */}
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center space-x-4">
              <button
                onClick={() => setShowLivePage(false)}
                className="flex items-center space-x-2 text-gray-600 hover:text-gray-800 transition-colors"
              >
                <span>←</span>
                <span>Retour au dashboard</span>
              </button>
              <div>
                <h1 className="text-4xl font-bold bg-gradient-to-r from-red-600 to-pink-600 bg-clip-text text-transparent flex items-center">
                  <span className="mr-3">📹</span>
                  Sessions Live
                </h1>
                <p className="text-gray-600 mt-2">Participez aux sessions interactives en temps réel</p>
              </div>
            </div>

            {user?.role === 'teacher' && (
              <button
                onClick={() => {
                  if (selectedCourse) {
                    handleCreateLive(selectedCourse);
                  } else {
                    // If no course selected, use the first available course or show selection
                    if (courses.length > 0) {
                      handleCreateLive(courses[0]);
                    } else {
                      alert('Vous devez d\'abord créer un cours pour organiser une session live.');
                    }
                  }
                }}
                className="bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700 text-white px-6 py-3 rounded-xl transition-all duration-200 font-semibold flex items-center space-x-2 shadow-lg hover:shadow-xl"
              >
                <span>➕</span>
                <span>Créer un Live</span>
              </button>
            )}
          </div>

          {/* Contenu */}
          {localLoading ? (
            <div className="text-center py-12">
              <div className="text-4xl mb-4">⏳</div>
              <p className="text-gray-600">Chargement des sessions live...</p>
            </div>
          ) : localLiveSessions.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-6xl mb-4">📹</div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune session disponible</h3>
              <p className="text-gray-600 mb-6">
                {user?.role === 'teacher' 
                  ? 'Créez votre première session live pour commencer à interagir avec vos étudiants !'
                  : 'Aucune session live n\'est disponible pour le moment.'
                }
              </p>
              {user?.role === 'teacher' && (
                <button
                  onClick={() => {
                    if (selectedCourse) {
                      handleCreateLive(selectedCourse);
                    } else {
                      // If no course selected, use the first available course or show selection
                      if (courses.length > 0) {
                        handleCreateLive(courses[0]);
                      } else {
                        alert('Vous devez d\'abord créer un cours pour organiser une session live.');
                      }
                    }
                  }}
                  className="bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700 text-white px-6 py-3 rounded-xl transition-all duration-200 font-semibold flex items-center space-x-2 mx-auto"
                >
                  <span>➕</span>
                  <span>Créer un Live</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {/* Lives en cours */}
              {localLiveSessions.filter(s => s.status === 'live').length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center">
                    <span className="mr-2">🔴</span>
                    Lives en cours
                    <span className="ml-2 animate-pulse bg-red-500 text-white text-xs px-2 py-1 rounded-full">
                      EN DIRECT
                    </span>
                  </h2>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {localLiveSessions.filter(s => s.status === 'live').map(session => (
                      <div key={session.id} className="bg-white rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-all duration-200 border-l-4 border-red-500">
                        <div className="p-6">
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center space-x-3">
                              <span className="text-2xl animate-pulse">🔴</span>
                              <div>
                                <h3 className="text-lg font-semibold text-gray-900">{session.title}</h3>
                                <p className="text-sm text-gray-600">{session.course_title}</p>
                              </div>
                            </div>
                            <div className="px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800 border border-red-200">
                              EN DIRECT
                            </div>
                          </div>
                          
                          {session.description && (
                            <p className="text-gray-600 text-sm mb-4">{session.description}</p>
                          )}
                          
                          <div className="flex items-center justify-between">
                            <div className="text-sm text-gray-500">
                              👨‍🏫 {session.teacher_name}
                            </div>
                            <button
                              onClick={() => handleJoinLive(session)}
                              className="bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700 text-white px-6 py-2 rounded-lg transition-all duration-200 font-medium flex items-center space-x-2"
                            >
                              <span>🚀</span>
                              <span>Rejoindre</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sessions programmées */}
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center">
                  <span className="mr-2">📅</span>
                  Sessions programmées
                </h2>
                
                {localLiveSessions.filter(s => s.status === 'scheduled').length === 0 ? (
                  <div className="bg-white rounded-xl shadow-lg p-8 text-center">
                    <div className="text-6xl mb-4">📅</div>
                    <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune session programmée</h3>
                    <p className="text-gray-600">
                      {user?.role === 'teacher' 
                        ? 'Créez votre première session live pour commencer !'
                        : 'Aucune session n\'est prévue pour le moment.'
                      }
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {localLiveSessions.filter(s => s.status === 'scheduled').map(session => (
                      <div key={session.id} className="bg-white rounded-xl shadow-lg overflow-hidden border-l-4 border-blue-500">
                        <div className="p-6">
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center space-x-3">
                              <span className="text-2xl">📅</span>
                              <div>
                                <h3 className="text-lg font-semibold text-gray-900">{session.title}</h3>
                                <p className="text-sm text-gray-600">{session.course_title}</p>
                              </div>
                            </div>
                            <div className="px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-200">
                              PROGRAMMÉ
                            </div>
                          </div>
                          
                          <div className="space-y-2 mb-4">
                            <div className="text-sm text-gray-600">
                              ⏰ {new Date(session.scheduled_start).toLocaleDateString('fr-FR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                            <div className="text-sm text-gray-600">
                              👨‍🏫 {session.teacher_name}
                            </div>
                          </div>
                          
                          {user?.id === session.teacher_id ? (
                            <button
                              onClick={async () => {
                                try {
                                  const result = await axios.post(`${API}/live-sessions/${session.id}/start`);
                                  if (result.data) {
                                    // Rafraîchir la liste
                                    const response = await axios.get(`${API}/live-sessions`);
                                    setLocalLiveSessions(response.data);
                                    alert('✅ Session démarrée avec succès !');
                                  }
                                } catch (error) {
                                  alert('❌ Erreur: ' + (error.response?.data?.detail || error.message));
                                }
                              }}
                              className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white px-4 py-2 rounded-lg font-medium transition-all duration-200"
                            >
                              ▶️ Démarrer maintenant
                            </button>
                          ) : (
                            <button
                              className="w-full bg-gray-100 text-gray-600 px-4 py-2 rounded-lg font-medium cursor-not-allowed"
                              disabled
                            >
                              ⏳ En attente du début
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sessions terminées avec replay */}
              {localLiveSessions.filter(s => s.status === 'ended').length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center">
                    <span className="mr-2">📹</span>
                    Replays disponibles
                  </h2>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                    {localLiveSessions.filter(s => s.status === 'ended').slice(0, 6).map(session => (
                      <div key={session.id} className="bg-white rounded-xl shadow-lg overflow-hidden border-l-4 border-green-500">
                        <div className="p-6">
                          <div className="flex items-center space-x-3 mb-4">
                            <span className="text-2xl">📹</span>
                            <div>
                              <h3 className="text-lg font-semibold text-gray-900">{session.title}</h3>
                              <p className="text-sm text-gray-600">{session.course_title}</p>
                            </div>
                          </div>
                          
                          <div className="space-y-2 mb-4">
                            <div className="text-sm text-gray-600">
                              👨‍🏫 {session.teacher_name}
                            </div>
                            <div className="text-sm text-gray-600">
                              ⏰ {new Date(session.actual_start || session.scheduled_start).toLocaleDateString('fr-FR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                          </div>
                          
                          <button
                            onClick={() => {
                              setCurrentLiveSession(session);
                              setShowLiveReplayModal(true);
                            }}
                            className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                          >
                            <span>▶️</span>
                            <span>Voir le Replay</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      {/* Header moderne */}
      <header className="bg-white/90 backdrop-blur-sm shadow-lg border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-4">
              <div className="flex items-center">
                <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl flex items-center justify-center text-white font-bold text-lg">
                  📚
                </div>
                <div className="ml-3">
                  <button 
                    onClick={() => {
                      setSelectedCourse(null);
                      setLessons([]);
                      setProgress([]);
                    }}
                    className="text-xl font-bold hover:opacity-80 transition-opacity duration-200 cursor-pointer"
                  >
                    <span className="text-slate-800">PERFECT</span>
                    <span className="text-orange-500"> TRAINING</span>
                  </button>
                  <p className="text-xs text-gray-500">Plateforme d'apprentissage moderne</p>
                </div>
              </div>
              
              {/* Navigation Lives */}
              <div className="flex items-center space-x-6 ml-8">
                <button
                  onClick={handleShowLives}
                  className="flex items-center space-x-2 px-4 py-2 bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700 text-white rounded-lg transition-all duration-200 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
                >
                  <span className="text-lg">📹</span>
                  <span className="font-semibold">Lives</span>
                  {liveSessions.filter(session => session.status === 'live').length > 0 && (
                    <span className="bg-white text-red-600 text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                      {liveSessions.filter(session => session.status === 'live').length}
                    </span>
                  )}
                </button>
              </div>
            </div>
            
            <div className="flex items-center space-x-4">
              <NotificationButton />
              <div className="hidden md:flex items-center space-x-3">
                <div className={`px-3 py-1 rounded-full text-xs font-medium ${
                  user?.role === 'teacher' 
                    ? 'bg-purple-100 text-purple-800' 
                    : user?.role === 'admin' 
                    ? 'bg-red-100 text-red-800' 
                    : 'bg-blue-100 text-blue-800'
                }`}>
                  {user?.role === 'teacher' ? '👨‍🏫 Professeur' : user?.role === 'admin' ? '🛡️ Administrateur' : '👨‍🎓 Étudiant'}
                </div>
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-gray-200">
                    {user?.profile_picture ? (
                      <img 
                        src={user.profile_picture} 
                        alt="Photo de profil" 
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
                        {user?.first_name ? user.first_name.charAt(0).toUpperCase() : user?.name?.charAt(0).toUpperCase() || '👤'}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-gray-900">
                      {user?.first_name ? `${user.first_name} ${user.name}` : user?.name}
                    </p>
                    <p className="text-xs text-gray-500">{user?.email}</p>
                  </div>
                </div>
              </div>
              
              {/* Bouton Historique des achats pour les étudiants */}
              {user?.role === 'student' && (
                <button
                  onClick={() => setShowPurchaseHistoryModal(true)}
                  className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white px-4 py-2 rounded-xl transition-all duration-200 flex items-center space-x-2 shadow-lg hover:shadow-xl"
                  title="Voir l'historique de mes achats"
                >
                  <span>💳</span>
                  <span className="hidden sm:inline">Mes Achats</span>
                </button>
              )}
              
              <button
                onClick={() => setShowProfileModal(true)}
                className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white px-4 py-2 rounded-xl transition-all duration-200 flex items-center space-x-2 shadow-lg hover:shadow-xl"
              >
                <span>👤</span>
                <span>Profil</span>
              </button>
              
              <button
                onClick={logout}
                className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white px-4 py-2 rounded-xl transition-all duration-200 flex items-center space-x-2 shadow-lg hover:shadow-xl"
              >
                <span>🚪</span>
                <span className="hidden sm:inline">Déconnexion</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Live Interface Modal */}
      {showLiveInterface && currentLiveSession && (
        <LiveInterfaceModal 
          session={currentLiveSession}
          onClose={handleLeaveLive}
          user={user}
        />
      )}

      {/* Page Lives */}
      {showLivePage ? (
        <LivesPage />
      ) : (
        <>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          {/* Sidebar moderne */}
          <div className="xl:col-span-1">
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 p-6 sticky top-24">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold bg-gradient-to-r from-gray-900 to-gray-600 bg-clip-text text-transparent flex items-center">
                  {user?.role === 'teacher' ? (
                    <>
                      <span className="mr-2">📋</span>
                      Mes Formations
                    </>
                  ) : (
                    <>
                      <span className="mr-2">🎓</span>
                      Mes Inscriptions
                    </>
                  )}
                </h2>
                {user?.role === 'teacher' && (
                  <button
                    onClick={() => setShowCreateCourse(true)}
                    className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-4 py-2 rounded-xl transition-all duration-200 text-sm font-medium shadow-lg hover:shadow-xl flex items-center space-x-2"
                  >
                    <span>➕</span>
                    <span>Nouveau</span>
                  </button>
                )}
              </div>

              <div className="space-y-3 max-h-96 overflow-y-auto">
                {courses.map(course => (
                  <div
                    key={course.id}
                    className={`group relative p-4 rounded-xl transition-all duration-200 cursor-pointer ${
                      selectedCourse?.id === course.id
                        ? 'bg-gradient-to-r from-blue-50 to-purple-50 border-2 border-blue-200 shadow-lg'
                        : 'bg-gray-50 hover:bg-gradient-to-r hover:from-gray-50 hover:to-blue-50 border border-gray-200 hover:border-blue-200 hover:shadow-md'
                    }`}
                  >
                    <div onClick={() => selectCourse(course)} className="flex-1">
                      <div className="flex items-start justify-between mb-2">
                        <h3 className="font-semibold text-gray-900 group-hover:text-blue-900 transition-colors">
                          {course.title}
                        </h3>
                        {selectedCourse?.id === course.id && (
                          <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 line-clamp-2">{course.description}</p>
                      
                      {user?.role === 'student' && (
                        <div className="mt-2 flex items-center text-xs text-green-600">
                          <span className="mr-1">✓</span>
                          Inscrit
                        </div>
                      )}
                    </div>
                    
                    {user?.role === 'teacher' && (
                      <div className="mt-3 pt-3 border-t border-gray-200 flex flex-wrap gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditCourse(course);
                          }}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center space-x-1 hover:bg-blue-50 px-2 py-1 rounded-lg transition-all"
                        >
                          <span>✏️</span>
                          <span>Modifier</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewCoursePDFs(course);
                          }}
                          className="text-orange-600 hover:text-orange-800 text-sm font-medium flex items-center space-x-1 hover:bg-orange-50 px-2 py-1 rounded-lg transition-all"
                        >
                          <span>📄</span>
                          <span>Supports PDF</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCreateQCM(course);
                          }}
                          className="text-purple-600 hover:text-purple-800 text-sm font-medium flex items-center space-x-1 hover:bg-purple-50 px-2 py-1 rounded-lg transition-all"
                          title="Créer une évaluation QCM"
                        >
                          <span>🧠</span>
                          <span>QCM</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCreatePracticalExercise(course);
                          }}
                          className="text-green-600 hover:text-green-800 text-sm font-medium flex items-center space-x-1 hover:bg-green-50 px-2 py-1 rounded-lg transition-all"
                          title="Créer un exercice pratique"
                        >
                          <span>📋</span>
                          <span>Exercice</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewEvaluationResults(course);
                          }}
                          className="text-indigo-600 hover:text-indigo-800 text-sm font-medium flex items-center space-x-1 hover:bg-indigo-50 px-2 py-1 rounded-lg transition-all"
                          title="Voir les résultats d'évaluation"
                        >
                          <span>📊</span>
                          <span>Résultats</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCreateLive(course);
                          }}
                          className="text-red-600 hover:text-red-800 text-sm font-medium flex items-center space-x-1 hover:bg-red-50 px-2 py-1 rounded-lg transition-all"
                          title="Créer une session live"
                        >
                          <span>📹</span>
                          <span>Lives</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                
                {user?.role === 'student' && courses.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-blue-100 to-purple-100 rounded-full flex items-center justify-center">
                      <span className="text-2xl">📚</span>
                    </div>
                    <p className="text-sm font-medium">Aucune inscription</p>
                    <p className="text-xs mt-1">Découvrez les cours ci-dessous</p>
                  </div>
                )}
              </div>

              {user?.role === 'student' && availableCourses.length > 0 && (
                <div className="mt-8">
                  <div className="border-t border-gray-200 pt-6">
                    <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center">
                      <span className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-2 py-1 rounded-full text-xs font-medium mr-3">
                        ✨ Nouveau
                      </span>
                      Formations Disponibles
                    </h3>
                    <div className="space-y-3 max-h-64 overflow-y-auto">
                      {availableCourses.map(course => (
                        <div key={course.id} className="p-4 bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl hover:from-green-100 hover:to-emerald-100 transition-all duration-200 group">
                          <h4 className="font-semibold text-gray-900 group-hover:text-green-900">{course.title}</h4>
                          <p className="text-sm text-gray-600 mt-1 line-clamp-2">{course.description}</p>
                          <div className="flex justify-between items-center mt-3">
                            <span className="text-xs text-green-600 flex items-center">
                              <span className="mr-1">👨‍🏫</span>
                              {course.teacher_name ? `Prof. ${course.teacher_name}` : 'Créé par un professeur'}
                            </span>
                            <button
                              onClick={() => enrollInCourse(course.id)}
                              className="bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white px-3 py-1 rounded-lg text-sm font-medium transition-all duration-200 shadow-md hover:shadow-lg"
                            >
                              S'inscrire
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {user?.role === 'student' && availableCourses.length === 0 && courses.length > 0 && (
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <div className="text-center py-6 text-gray-500">
                    <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-green-100 to-emerald-100 rounded-full flex items-center justify-center">
                      <span className="text-2xl">🎉</span>
                    </div>
                    <h3 className="text-lg font-semibold text-gray-700 mb-2">Félicitations !</h3>
                    <p className="text-sm">Vous êtes inscrit à toutes les formations disponibles</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Contenu principal moderne */}
          <div className="xl:col-span-3">
            {selectedCourse ? (
              <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 overflow-hidden">
                {/* En-tête du cours */}
                <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 p-8 text-white">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center mb-3">
                        <span className="text-3xl mr-3">📚</span>
                        <div>
                          <h2 className="text-3xl font-bold">{selectedCourse.title}</h2>
                          <p className="text-blue-100 mt-2 text-lg">{selectedCourse.description}</p>
                        </div>
                      </div>
                      
                      {/* Statistiques rapides */}
                      <div className="flex items-center space-x-6 mt-6">
                        <div className="bg-white/20 backdrop-blur-sm rounded-xl px-4 py-2">
                          <div className="text-sm text-blue-100">Chapitres</div>
                          <div className="text-2xl font-bold">{chapters.length}</div>
                        </div>
                        {user?.role === 'student' && (
                          <div className="bg-white/20 backdrop-blur-sm rounded-xl px-4 py-2">
                            <div className="text-sm text-blue-100">Progression</div>
                            <div className="text-2xl font-bold">
                              {lessons.length > 0 
                                ? Math.round((progress.filter(p => p.watched).length / lessons.length) * 100)
                                : 0}%
                            </div>
                          </div>
                        )}
                        {user?.role === 'teacher' && progress.length > 0 && (
                          <div className="bg-white/20 backdrop-blur-sm rounded-xl px-4 py-2">
                            <div className="text-sm text-blue-100">Étudiants</div>
                            <div className="text-2xl font-bold">
                              {new Set(progress.map(p => p.student_id)).size}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex flex-col space-y-3">
                      {user?.role === 'teacher' && (
                        <>
                          <button
                            onClick={() => setShowCreateLesson(true)}
                            className="bg-white/20 hover:bg-white/30 backdrop-blur-sm text-white px-6 py-3 rounded-xl transition-all duration-200 font-medium flex items-center space-x-2 shadow-lg hover:shadow-xl"
                          >
                            <span>➕</span>
                            <span>Ajouter un chapitre</span>
                          </button>
                          <button
                            onClick={() => setShowStats(true)}
                            className="bg-white/20 hover:bg-white/30 backdrop-blur-sm text-white px-6 py-3 rounded-xl transition-all duration-200 font-medium flex items-center space-x-2 shadow-lg hover:shadow-xl"
                          >
                            <span>📊</span>
                            <span>Statistiques</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Contenu adaptatif - Chapitres ou Cours */}
                <div className="p-8">
                  {!selectedChapter ? (
                    /* Affichage des chapitres de la formation */
                    <>
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-2xl font-bold text-gray-900 flex items-center">
                          <span className="mr-3">📋</span>
                          Chapitres de la formation
                        </h3>
                        {user?.role === 'teacher' && (
                          <button
                            onClick={() => setShowCreateChapter(true)}
                            className="bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white px-4 py-2 rounded-xl transition-all duration-200 font-medium flex items-center space-x-2 shadow-lg hover:shadow-xl"
                          >
                            <span>➕</span>
                            <span>Nouveau chapitre</span>
                          </button>
                        )}
                      </div>
                      
                      <div className="grid gap-6">
                        {chapters.length > 0 ? (
                          <>
                            {/* Affichage du pricing pour les étudiants */}
                            {user?.role === 'student' && coursePricing && (
                              <div className="mb-6 bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl p-4">
                                <h3 className="text-lg font-semibold text-gray-900 mb-3">💰 Informations de Prix</h3>
                                <div className="grid grid-cols-2 gap-4">
                                  <div className="bg-white rounded-lg p-3 border border-green-100">
                                    <div className="text-sm text-gray-600">Formation complète</div>
                                    <div className="text-2xl font-bold text-green-600">${coursePricing.full_price}</div>
                                    <div className="text-xs text-gray-500">{coursePricing.total_chapters} chapitres</div>
                                  </div>
                                  <div className="bg-white rounded-lg p-3 border border-blue-100">
                                    <div className="text-sm text-gray-600">Par chapitre</div>
                                    <div className="text-2xl font-bold text-blue-600">${coursePricing.chapter_price}</div>
                                    <div className="text-xs text-gray-500">Achat individuel</div>
                                  </div>
                                </div>
                                {!courseAccess?.has_full_access && coursePricing.paid_chapters > 0 && (
                                  <div className="mt-3 flex justify-center">
                                    <button
                                      onClick={handlePurchaseFullCourse}
                                      className="bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white px-6 py-2 rounded-lg font-medium transition-all duration-200 shadow-lg hover:shadow-xl"
                                    >
                                      🛒 Acheter toute la formation (${coursePricing.full_price})
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {chapters.map((chapter, index) => {
                              const accessible = isChapterAccessible(chapter.id);
                              const purchased = isChapterPurchased(chapter.id);
                              const free = isChapterFree(chapter, index);
                              
                              return (
                                <div
                                  key={chapter.id}
                                  className={`group ${
                                    accessible 
                                      ? 'bg-gradient-to-r from-gray-50 to-blue-50 hover:from-blue-50 hover:to-purple-50 border border-gray-200 hover:border-blue-300 cursor-pointer' 
                                      : 'bg-gradient-to-r from-gray-100 to-gray-200 border border-gray-300'
                                  } rounded-xl p-6 transition-all duration-200 ${accessible ? 'hover:shadow-lg' : ''}`}
                                >
                                  <div className="flex items-center justify-between">
                                    <div 
                                      className={`flex items-center space-x-4 flex-1 ${accessible ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                      onClick={() => accessible ? selectChapter(chapter) : null}
                                    >
                                      <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-lg ${
                                        accessible 
                                          ? 'bg-gradient-to-r from-blue-500 to-purple-600' 
                                          : 'bg-gray-400'
                                      }`}>
                                        {accessible ? (index + 1) : '🔒'}
                                      </div>
                                      <div className="flex-1">
                                        <div className="flex items-center space-x-2">
                                          <h4 className={`text-lg font-semibold ${
                                            accessible ? 'text-gray-900 group-hover:text-blue-900' : 'text-gray-500'
                                          }`}>
                                            {chapter.title}
                                          </h4>
                                          {free && (
                                            <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-xs font-medium">
                                              🆓 GRATUIT
                                            </span>
                                          )}
                                          {purchased && !free && (
                                            <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded-full text-xs font-medium">
                                              ✅ ACHETÉ
                                            </span>
                                          )}
                                          {!accessible && !free && (
                                            <span className="bg-red-100 text-red-700 px-2 py-1 rounded-full text-xs font-medium">
                                              🔒 VERROUILLÉ
                                            </span>
                                          )}
                                        </div>
                                        <p className={`text-sm mt-1 ${
                                          accessible ? 'text-gray-600' : 'text-gray-400'
                                        }`}>
                                          {chapter.description}
                                        </p>
                                        {!accessible && !free && user?.role === 'student' && (
                                          <div className="mt-2 text-xs text-orange-600">
                                            💳 Prix: ${chapter.price || coursePricing?.chapter_price || 15} - Cliquez sur "Déverrouiller" pour acheter
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center space-x-3">
                                      {/* Bouton d'achat pour les étudiants sur chapitres verrouillés */}
                                      {user?.role === 'student' && !accessible && !free && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handlePurchaseChapter(chapter);
                                          }}
                                          className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white px-4 py-2 rounded-lg font-medium transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2"
                                        >
                                          <span>🔓</span>
                                          <span>Déverrouiller</span>
                                        </button>
                                      )}
                                      
                                      {/* Bouton de modification pour les enseignants */}
                                      {user?.role === 'teacher' && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setChapterToEdit(chapter);
                                            setShowEditChapter(true);
                                          }}
                                          className="bg-blue-100 hover:bg-blue-200 text-blue-700 p-2 rounded-lg transition duration-200 opacity-0 group-hover:opacity-100"
                                          title="Modifier le chapitre"
                                        >
                                          <span className="text-sm">✏️</span>
                                        </button>
                                      )}
                                      
                                      {/* Indicateur d'accès */}
                                      <div className={`${
                                        accessible 
                                          ? 'text-blue-500 group-hover:text-blue-700 cursor-pointer' 
                                          : 'text-gray-400 cursor-not-allowed'
                                      }`} onClick={() => accessible ? selectChapter(chapter) : null}>
                                        <span className="text-xl">{accessible ? '▶' : '🚫'}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </>
                        ) : (
                          <div className="text-center py-16 text-gray-500">
                            <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-r from-gray-100 to-blue-100 rounded-full flex items-center justify-center">
                              <span className="text-4xl">📋</span>
                            </div>
                            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun chapitre disponible</h3>
                            <p className="text-gray-600">
                              {user?.role === 'teacher' 
                                ? 'Commencez par créer votre premier chapitre pour cette formation.'
                                : 'Le professeur n\'a pas encore ajouté de chapitres à cette formation.'}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Section Évaluation Finale */}
                      <div className="mt-12 border-t border-gray-200 pt-8">
                        <div className="flex items-center justify-between mb-6">
                          <h3 className="text-2xl font-bold text-gray-900 flex items-center">
                            <span className="mr-3">🎯</span>
                            Évaluation Finale
                          </h3>
                          {user?.role === 'student' && (
                            <button
                              onClick={() => handleViewFinalStatus(selectedCourse)}
                              className="bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 text-white px-4 py-2 rounded-xl transition-all duration-200 font-medium flex items-center space-x-2 shadow-lg hover:shadow-xl"
                            >
                              <span>📊</span>
                              <span>Mon Statut</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* QCM Evaluation Card */}
                          <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border border-purple-200 rounded-xl p-6">
                            <div className="flex items-center justify-between mb-4">
                              <div className="flex items-center space-x-3">
                                <div className="w-12 h-12 bg-purple-500 rounded-xl flex items-center justify-center text-white text-xl">
                                  🧠
                                </div>
                                <div>
                                  <h4 className="text-lg font-semibold text-gray-900">QCM d'évaluation</h4>
                                  <p className="text-sm text-gray-600">Questions à choix multiples</p>
                                </div>
                              </div>
                              <div className="text-2xl text-purple-500">
                                {loadingEvaluations ? '⏳' : (qcmEvaluation ? '✅' : '⏸️')}
                              </div>
                            </div>
                            
                            {user?.role === 'teacher' ? (
                              <div className="space-y-3">
                                <button
                                  onClick={() => handleCreateQCM(selectedCourse)}
                                  className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                >
                                  <span>➕</span>
                                  <span>Créer QCM</span>
                                </button>
                                <button
                                  onClick={() => handleViewQCM(selectedCourse)}
                                  className="w-full bg-white hover:bg-gray-50 text-purple-700 border border-purple-200 px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                >
                                  <span>👁️</span>
                                  <span>Voir QCM</span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div className="bg-white/50 backdrop-blur-sm rounded-lg p-3">
                                  <div className="text-sm text-gray-600">
                                    <div className="flex justify-between mb-1">
                                      <span>Durée:</span>
                                      <span className="font-medium">1h30</span>
                                    </div>
                                    <div className="flex justify-between mb-1">
                                      <span>Tentatives:</span>
                                      <span className="font-medium">1 seule</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>Seuil:</span>
                                      <span className="font-medium">10/20</span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleViewQCM(selectedCourse)}
                                  className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                  disabled={loadingEvaluations}
                                >
                                  <span>🚀</span>
                                  <span>Commencer</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Practical Exercise Card */}
                          <div className="bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 rounded-xl p-6">
                            <div className="flex items-center justify-between mb-4">
                              <div className="flex items-center space-x-3">
                                <div className="w-12 h-12 bg-green-500 rounded-xl flex items-center justify-center text-white text-xl">
                                  📋
                                </div>
                                <div>
                                  <h4 className="text-lg font-semibold text-gray-900">Exercice pratique</h4>
                                  <p className="text-sm text-gray-600">Travail à rendre</p>
                                </div>
                              </div>
                              <div className="text-2xl text-green-500">
                                {loadingEvaluations ? '⏳' : (practicalExercise ? '✅' : '⏸️')}
                              </div>
                            </div>
                            
                            {user?.role === 'teacher' ? (
                              <div className="space-y-3">
                                <button
                                  onClick={() => handleCreatePracticalExercise(selectedCourse)}
                                  className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                >
                                  <span>➕</span>
                                  <span>Créer Exercice</span>
                                </button>
                                <button
                                  onClick={() => handleViewPracticalExercise(selectedCourse)}
                                  className="w-full bg-white hover:bg-gray-50 text-green-700 border border-green-200 px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                >
                                  <span>👁️</span>
                                  <span>Voir Exercice</span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div className="bg-white/50 backdrop-blur-sm rounded-lg p-3">
                                  <div className="text-sm text-gray-600">
                                    <div className="flex justify-between mb-1">
                                      <span>Format:</span>
                                      <span className="font-medium">PDF uniquement</span>
                                    </div>
                                    <div className="flex justify-between mb-1">
                                      <span>Taille max:</span>
                                      <span className="font-medium">20MB</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>Correction:</span>
                                      <span className="font-medium">Manuelle</span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleViewPracticalExercise(selectedCourse)}
                                  className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center justify-center space-x-2"
                                  disabled={loadingEvaluations}
                                >
                                  <span>📄</span>
                                  <span>Voir Exercice</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {user?.role === 'student' && (
                          <div className="mt-6 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4">
                            <div className="flex items-start space-x-3">
                              <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center text-white text-sm">
                                ℹ️
                              </div>
                              <div>
                                <h5 className="font-semibold text-blue-900 mb-1">Accès aux évaluations</h5>
                                <p className="text-sm text-blue-700">
                                  Les évaluations finales ne sont accessibles qu'après avoir terminé tous les chapitres du cours.
                                  Note finale = (QCM + Exercice) / 2. Validation requise : ≥10/20 pour chaque évaluation.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* Affichage des cours du chapitre sélectionné */
                    <>
                      <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center space-x-4">
                          <button
                            onClick={() => setSelectedChapter(null)}
                            className="text-blue-600 hover:text-blue-800 flex items-center space-x-2 font-medium"
                          >
                            <span>←</span>
                            <span>Retour aux chapitres</span>
                          </button>
                        </div>
                        {user?.role === 'teacher' && (
                          <button
                            onClick={() => setShowCreateLesson(true)}
                            className="bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white px-4 py-2 rounded-xl transition-all duration-200 font-medium flex items-center space-x-2 shadow-lg hover:shadow-xl"
                          >
                            <span>➕</span>
                            <span>Nouveau cours</span>
                          </button>
                        )}
                      </div>

                      <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 rounded-xl p-4 mb-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">
                          📚 {selectedChapter.title}
                        </h3>
                        <p className="text-gray-600 text-sm">
                          {selectedChapter.description}
                        </p>
                      </div>
                      
                      {lessons.length > 0 && user?.role === 'student' && (
                        <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl px-4 py-2 mb-6">
                          <div className="text-sm text-green-600 font-medium">
                            {progress.filter(p => p.watched).length} / {lessons.length} cours terminés
                          </div>
                          <div className="w-32 bg-green-200 rounded-full h-2 mt-1">
                            <div 
                              className="bg-gradient-to-r from-green-500 to-emerald-500 h-2 rounded-full transition-all duration-500"
                              style={{ 
                                width: `${lessons.length > 0 ? (progress.filter(p => p.watched).length / lessons.length) * 100 : 0}%` 
                              }}
                            ></div>
                          </div>
                        </div>
                      )}
                      
                      <div className="space-y-6">
                        {lessons.length > 0 ? (
                          lessons.map((lesson, index) => (
                            <LessonCard 
                              key={lesson.id} 
                              lesson={lesson} 
                              progress={progress.find(p => p.lesson_id === lesson.id)}
                              onProgressUpdate={() => fetchProgress(selectedCourse.id)}
                              onPDFUpload={() => handlePDFUpload(lesson)}
                              index={index + 1}
                            />
                          ))
                        ) : (
                          <div className="text-center py-16 text-gray-500">
                            <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-r from-gray-100 to-blue-100 rounded-full flex items-center justify-center">
                              <span className="text-4xl">🎬</span>
                            </div>
                            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun cours disponible</h3>
                            <p className="text-gray-600">
                              {user?.role === 'teacher' 
                                ? 'Commencez par ajouter votre premier cours à ce chapitre.'
                                : 'Le professeur n\'a pas encore ajouté de cours à ce chapitre.'}
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 p-12 text-center">
                <div className="w-24 h-24 mx-auto mb-8 bg-gradient-to-r from-blue-100 via-purple-100 to-indigo-100 rounded-full flex items-center justify-center">
                  <span className="text-4xl">🎓</span>
                </div>
                <h2 className="text-3xl font-bold mb-4">
                  <span className="text-slate-800">Bienvenue sur </span>
                  <span className="text-slate-800">PERFECT</span>
                  <span className="text-orange-500"> TRAINING</span>
                </h2>
                <p className="text-gray-600 text-lg mb-8 max-w-2xl mx-auto leading-relaxed">
                  {user?.role === 'teacher' 
                    ? 'Créez et gérez vos cours, ajoutez des chapitres interactifs avec des vidéos et des quiz, et suivez la progression de vos étudiants en temps réel.'
                    : 'Découvrez des cours passionnants, regardez des vidéos éducatives, participez aux discussions et testez vos connaissances avec des quiz interactifs.'
                  }
                </p>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
                  <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-6 rounded-2xl border border-blue-200">
                    <div className="w-12 h-12 bg-blue-500 rounded-xl flex items-center justify-center text-white text-xl mb-4 mx-auto">
                      🎬
                    </div>
                    <h3 className="font-semibold text-blue-900 mb-2">Vidéos Interactives</h3>
                    <p className="text-sm text-blue-700">Regardez des contenus éducatifs avec suivi de progression automatique</p>
                  </div>
                  
                  <div className="bg-gradient-to-br from-purple-50 to-purple-100 p-6 rounded-2xl border border-purple-200">
                    <div className="w-12 h-12 bg-purple-500 rounded-xl flex items-center justify-center text-white text-xl mb-4 mx-auto">
                      🧠
                    </div>
                    <h3 className="font-semibold text-purple-900 mb-2">Quiz Adaptatifs</h3>
                    <p className="text-sm text-purple-700">Testez vos connaissances avec des quiz personnalisés</p>
                  </div>
                  
                  <div className="bg-gradient-to-br from-green-50 to-green-100 p-6 rounded-2xl border border-green-200">
                    <div className="w-12 h-12 bg-green-500 rounded-xl flex items-center justify-center text-white text-xl mb-4 mx-auto">
                      💬
                    </div>
                    <h3 className="font-semibold text-green-900 mb-2">Discussions</h3>
                    <p className="text-sm text-green-700">Échangez avec vos professeurs et autres étudiants</p>
                  </div>
                </div>
                
                <div className="mt-8">
                  {user?.role === 'teacher' ? (
                    <button
                      onClick={() => setShowCreateCourse(true)}
                      className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-8 py-4 rounded-2xl transition-all duration-200 font-semibold text-lg shadow-xl hover:shadow-2xl"
                    >
                      🚀 Créer mon premier cours
                    </button>
                  ) : (
                    <p className="text-gray-500">
                      👈 Sélectionnez un cours dans la barre latérale pour commencer votre apprentissage
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {showCreateCourse && (
        <CreateCourseModal
          onClose={() => setShowCreateCourse(false)}
          onSuccess={() => {
            fetchCourses();
            setShowCreateCourse(false);
          }}
        />
      )}

      {showCreateChapter && selectedCourse && (
        <CreateChapterModal
          courseId={selectedCourse.id}
          onClose={() => setShowCreateChapter(false)}
          onSuccess={() => {
            fetchChapters(selectedCourse.id);
            setShowCreateChapter(false);
          }}
        />
      )}

      {showEditChapter && chapterToEdit && (
        <EditChapterModal
          chapter={chapterToEdit}
          onClose={() => {
            setShowEditChapter(false);
            setChapterToEdit(null);
          }}
          onSuccess={() => {
            fetchChapters(selectedCourse.id);
            setShowEditChapter(false);
            setChapterToEdit(null);
          }}
        />
      )}

      {showCreateLesson && selectedChapter && (
        <CreateLessonModal
          chapterId={selectedChapter.id}
          onClose={() => setShowCreateLesson(false)}
          onSuccess={() => {
            fetchLessons(selectedChapter.id);
            setShowCreateLesson(false);
          }}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          onClose={() => setShowProfileModal(false)}
          onSuccess={() => {
            setShowProfileModal(false);
            // Refresh user data - would need to implement this
          }}
        />
      )}

      {showEditCourse && courseToEdit && (
        <EditCourseModal
          course={courseToEdit}
          onClose={() => {
            setShowEditCourse(false);
            setCourseToEdit(null);
          }}
          onSuccess={() => {
            fetchCourses();
            setShowEditCourse(false);
            setCourseToEdit(null);
          }}
        />
      )}

      {showStats && selectedCourse && (
        <StatsModal
          course={selectedCourse}
          progress={progress}
          lessons={lessons}
          chapters={chapters}
          onClose={() => setShowStats(false)}
        />
      )}

      {/* Purchase Modal */}
      {showPurchaseModal && selectedCourse && (
        <PurchaseModal
          course={selectedCourse}
          chapter={selectedChapterToPurchase}
          purchaseType={purchaseType}
          pricing={coursePricing}
          onClose={() => {
            setShowPurchaseModal(false);
            setSelectedChapterToPurchase(null);
          }}
          onSuccess={() => {
            // Actualiser les données d'accès après achat
            fetchCourseAccess(selectedCourse.id);
            setShowPurchaseModal(false);
            setSelectedChapterToPurchase(null);
          }}
        />
      )}
        </>
      )}

      {/* Purchase History Modal */}
      {showPurchaseHistoryModal && user?.role === 'student' && (
        <PurchaseHistoryModal
          onClose={() => setShowPurchaseHistoryModal(false)}
        />
      )}

      {/* Create Live Session Modal */}
      {showCreateLiveModal && selectedCourseForLive && (
        <CreateLiveModal
          course={selectedCourseForLive}
          onClose={() => {
            setShowCreateLiveModal(false);
            setSelectedCourseForLive(null);
          }}
          onSuccess={() => {
            fetchLiveSessions();
            setShowCreateLiveModal(false);
            setSelectedCourseForLive(null);
          }}
        />
      )}

      {/* PDF Upload Modal */}
      {showPDFUploadModal && selectedLessonForPDF && (
        <PDFUploadModal
          lesson={selectedLessonForPDF}
          onClose={() => {
            setShowPDFUploadModal(false);
            setSelectedLessonForPDF(null);
          }}
          onSuccess={() => {
            // Actualiser les données de la leçon
            setShowPDFUploadModal(false);
            setSelectedLessonForPDF(null);
            // Ici on pourrait actualiser les données des leçons
          }}
        />
      )}

      {/* Course PDFs List Modal */}
      {showPDFListModal && coursePDFs && (
        <CoursePDFsModal
          courseData={coursePDFs}
          userRole={user?.role}
          onClose={() => {
            setShowPDFListModal(false);
            setCoursePDFs(null);
          }}
          onDownload={handleDownloadPDF}
          onDelete={handleDeletePDF}
        />
      )}

      {/* Final Evaluation System Modals */}
      {showQCMCreationModal && selectedCourseForEvaluation && (
        <QCMCreationModal
          course={selectedCourseForEvaluation}
          onClose={() => {
            setShowQCMCreationModal(false);
            setSelectedCourseForEvaluation(null);
          }}
          onSuccess={async () => {
            if (selectedCourseForEvaluation) {
              await fetchQCMEvaluation(selectedCourseForEvaluation.id);
            }
            setShowQCMCreationModal(false);
            setSelectedCourseForEvaluation(null);
          }}
        />
      )}

      {showQCMViewModal && selectedCourseForEvaluation && (
        <QCMViewModal
          course={selectedCourseForEvaluation}
          qcmEvaluation={qcmEvaluation}
          user={user}
          onClose={() => {
            setShowQCMViewModal(false);
            setSelectedCourseForEvaluation(null);
            setQCMEvaluation(null);
            setQCMAttempt(null);
            setQCMTimer(null);
          }}
          onStartAttempt={startQCMAttempt}
          formatTime={formatTime}
          qcmTimer={qcmTimer}
          qcmAttempt={qcmAttempt}
        />
      )}

      {showPracticalExerciseModal && selectedCourseForEvaluation && (
        <PracticalExerciseModal
          course={selectedCourseForEvaluation}
          onClose={() => {
            setShowPracticalExerciseModal(false);
            setSelectedCourseForEvaluation(null);
          }}
          onSuccess={async () => {
            if (selectedCourseForEvaluation) {
              await fetchPracticalExercise(selectedCourseForEvaluation.id);
            }
            setShowPracticalExerciseModal(false);
            setSelectedCourseForEvaluation(null);
          }}
        />
      )}

      {showExerciseSubmissionModal && selectedCourseForEvaluation && (
        <ExerciseSubmissionModal
          course={selectedCourseForEvaluation}
          practicalExercise={practicalExercise}
          onClose={() => {
            setShowExerciseSubmissionModal(false);
            setSelectedCourseForEvaluation(null);
            setPracticalExercise(null);
          }}
          onSuccess={async () => {
            if (selectedCourseForEvaluation) {
              await fetchPracticalExercise(selectedCourseForEvaluation.id);
              await fetchFinalEvaluationStatus(selectedCourseForEvaluation.id);
            }
            setShowExerciseSubmissionModal(false);
            setSelectedCourseForEvaluation(null);
          }}
        />
      )}

      {showFinalStatusModal && selectedCourseForEvaluation && (
        <FinalEvaluationStatusModal
          course={selectedCourseForEvaluation}
          finalStatus={finalEvaluationStatus}
          onClose={() => {
            setShowFinalStatusModal(false);
            setSelectedCourseForEvaluation(null);
            setFinalEvaluationStatus(null);
          }}
        />
      )}

      {showGradingModal && selectedCourseForEvaluation && (
        <ExerciseGradingModal
          course={selectedCourseForEvaluation}
          submissions={exerciseSubmissions}
          onClose={() => {
            setShowGradingModal(false);
            setSelectedCourseForEvaluation(null);
            setExerciseSubmissions([]);
          }}
          onSuccess={async () => {
            if (selectedCourseForEvaluation) {
              await fetchExerciseSubmissions(selectedCourseForEvaluation.id);
              await fetchFinalEvaluationStatus(selectedCourseForEvaluation.id);
            }
          }}
        />
      )}
    </div>
  );
};

const LessonCard = ({ lesson, progress, onProgressUpdate, onPDFUpload, index }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCompleted, setIsCompleted] = useState(progress?.watched || false);
  const [currentTime, setCurrentTime] = useState(progress?.watch_time || 0);
  const [showComments, setShowComments] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [quizAttempts, setQuizAttempts] = useState([]);
  const [videoDuration, setVideoDuration] = useState(0);
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
  const [pdfSupport, setPdfSupport] = useState(null);
  const [loadingPDF, setLoadingPDF] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    setIsCompleted(progress?.watched || false);
    setCurrentTime(progress?.watch_time || 0);
    // Charger automatiquement le quiz quand le chapitre est affiché
    fetchQuiz();
  }, [progress, lesson.id]);

  useEffect(() => {
    fetchPDFSupport();
  }, [lesson.id]);

  const fetchPDFSupport = async () => {
    try {
      setLoadingPDF(true);
      const response = await axios.get(`${API}/lessons/${lesson.id}/pdf-support`);
      if (response.data.has_pdf) {
        setPdfSupport(response.data.pdf_support);
      }
    } catch (error) {
      console.error('Error fetching PDF support:', error);
      // Ne pas afficher d'erreur si pas de PDF ou accès non autorisé
    } finally {
      setLoadingPDF(false);
    }
  };

  const handlePDFUpload = () => {
    if (onPDFUpload) {
      onPDFUpload();
    }
  };

  const handleDownloadPDF = async () => {
    if (!pdfSupport) return;
    
    try {
      const response = await axios.get(`${API}/lessons/${lesson.id}/pdf-support/download`, {
        responseType: 'blob'
      });
      
      // Créer un lien de téléchargement
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${pdfSupport.display_name}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading PDF:', error);
      if (error.response?.status === 402) {
        alert('Accès non autorisé. Vous devez acheter ce chapitre pour télécharger le support PDF.');
      } else {
        alert('Erreur lors du téléchargement du fichier PDF');
      }
    }
  };

  const handleDeletePDF = async () => {
    if (!pdfSupport) return;
    
    const confirmDelete = window.confirm(
      `Êtes-vous sûr de vouloir supprimer le support PDF "${pdfSupport.display_name}" ?\n\n` +
      `Cette action est irréversible.`
    );
    
    if (!confirmDelete) return;

    try {
      await axios.delete(`${API}/lessons/${lesson.id}/pdf-support`);
      alert('Support PDF supprimé avec succès');
      setPdfSupport(null);
    } catch (error) {
      console.error('Error deleting PDF:', error);
      alert('Erreur lors de la suppression du support PDF');
    }
  };

  const updateProgress = async (watchTime, watched = false, duration = 0) => {
    // Éviter les appels multiples avec les mêmes valeurs
    if (isUpdatingProgress) return;
    
    try {
      setIsUpdatingProgress(true);
      
      // Validation des paramètres
      const safeWatchTime = Number(watchTime) || 0;
      const safeDuration = Number(duration) || videoDuration || 100;
      
      // Éviter les valeurs invalides
      if (safeWatchTime < 0 || safeDuration <= 0 || safeWatchTime > safeDuration + 10) {
        console.warn('Valeurs de progression invalides ignorées:', { watchTime: safeWatchTime, duration: safeDuration });
        return;
      }
      
      const formData = new FormData();
      formData.append('watch_time', Math.round(safeWatchTime));
      formData.append('total_duration', Math.round(safeDuration));
      formData.append('watched', watched);
      
      const response = await axios.post(`${API}/lessons/${lesson.id}/progress`, formData);
      
      if (response && response.status === 200) {
        if (watched) {
          setIsCompleted(true);
        }
        setCurrentTime(safeWatchTime);
        
        // Call the callback to refresh progress data
        if (onProgressUpdate) {
          onProgressUpdate();
        }
        
        console.log('Progress updated successfully:', { 
          watchTime: safeWatchTime, 
          watched, 
          duration: safeDuration 
        });
      }
    } catch (error) {
      console.error('Failed to update progress:', error);
      if (watched) {
        // Show user-friendly error message for mark as complete failures
        alert('Erreur lors de la mise à jour de la progression. Veuillez réessayer.');
      }
      // Ne pas afficher d'erreur pour les mises à jour automatiques de progression
    } finally {
      setIsUpdatingProgress(false);
    }
  };

  const handleMarkComplete = async () => {
    try {
      // Provide immediate visual feedback
      setIsCompleted(true);
      
      // Use meaningful values for mark as complete - even if video wasn't watched
      const watchTime = currentTime || 0;
      const duration = videoDuration || 100; // Default duration to avoid 0/0 calculations
      
      const formData = new FormData();
      formData.append('watch_time', watchTime);
      formData.append('total_duration', duration);
      formData.append('watched', true); // Always true for mark as complete
      
      const response = await axios.post(`${API}/lessons/${lesson.id}/progress`, formData);
      
      if (response && response.status === 200) {
        console.log('Lesson marked as complete successfully');
        
        // Call the callback to refresh progress data
        if (onProgressUpdate) {
          onProgressUpdate();
        }
      } else {
        // Revert UI state if API call failed
        setIsCompleted(false);
      }
    } catch (error) {
      console.error('Failed to mark lesson as complete:', error);
      // Revert UI state if error occurred
      setIsCompleted(false);
      alert('Erreur lors du marquage comme terminé. Veuillez réessayer.');
    }
  };



  const fetchQuiz = async () => {
    try {
      const response = await axios.get(`${API}/lessons/${lesson.id}/quiz`);
      setQuiz(response.data);
    } catch (error) {
      console.error('Failed to fetch quiz:', error);
    }
  };

  const fetchQuizAttempts = async () => {
    try {
      const response = await axios.get(`${API}/lessons/${lesson.id}/quiz/attempts`);
      setQuizAttempts(response.data);
    } catch (error) {
      console.error('Failed to fetch quiz attempts:', error);
    }
  };

  const handleShowComments = () => {
    setShowComments(!showComments);
  };

  const handleShowQuiz = () => {
    setShowQuiz(!showQuiz);
    if (!showQuiz) {
      fetchQuiz();
      fetchQuizAttempts();
    }
  };

  return (
    <div className="border border-gray-200 rounded-lg p-4" data-lesson-id={lesson.id}>
      <div className="flex justify-between items-start mb-2">
        <div>
          <h4 className="font-medium text-gray-900 mb-1">{lesson.title}</h4>
          {user?.role === 'student' && (
            <div className="flex items-center space-x-2">
              {isCompleted ? (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                  ✓ Terminé
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                  En cours
                </span>
              )}
              {currentTime > 0 && (
                <span className="text-xs text-gray-500">
                  Temps regardé: {Math.floor(currentTime / 60)}m {Math.floor(currentTime % 60)}s
                  {videoDuration > 0 && ` / ${Math.floor(videoDuration / 60)}m ${Math.floor(videoDuration % 60)}s`}
                </span>
              )}
              {videoDuration > 0 && currentTime > 0 && (
                <span className="text-xs text-blue-600">
                  {Math.round((currentTime / videoDuration) * 100)}% regardé
                </span>
              )}
            </div>
          )}
        </div>
        {user?.role === 'teacher' && (
          <EditLessonModal lesson={lesson} onLessonUpdated={onProgressUpdate} />
        )}
      </div>
      
      <p className="text-sm text-gray-600 mb-4">{lesson.description}</p>
      
      {(lesson.video_filename || lesson.video_data) && (
        <div className="mb-6">
          {/* Conteneur vidéo avec aspect ratio optimisé */}
          <div className="relative bg-gray-900 rounded-xl overflow-hidden shadow-lg">
            {/* Barre de progression personnalisée */}
            {user?.role === 'student' && videoDuration > 0 && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-gray-700 z-10">
                <div 
                  className="h-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${(currentTime / videoDuration) * 100}%` }}
                />
              </div>
            )}
            
            {/* Lecteur vidéo */}
            <video
              className="w-full aspect-video object-contain bg-black"
              controls
              controlsList="nodownload"
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => {
                const duration = e.target.duration;
                if (duration && !isNaN(duration) && isFinite(duration)) {
                  setVideoDuration(duration);
                }
              }}
              onTimeUpdate={(e) => {
                try {
                  const time = e.target.currentTime;
                  const duration = e.target.duration;
                  
                  // Validation des valeurs
                  if (!time || !duration || isNaN(time) || isNaN(duration) || !isFinite(time) || !isFinite(duration)) {
                    return;
                  }
                  
                  setCurrentTime(time);
                  
                  if (user?.role === 'student') {
                    // Update progress every 5 seconds to avoid too many API calls
                    // Use a more reliable method to prevent too many calls
                    const timeInt = Math.floor(time);
                    if (timeInt > 0 && timeInt % 5 === 0 && timeInt !== Math.floor(currentTime)) {
                      updateProgress(time, false, duration);
                    }
                  }
                } catch (error) {
                  console.error('Erreur lors de la mise à jour du temps vidéo:', error);
                }
              }}
              onEnded={() => {
                try {
                  if (user?.role === 'student') {
                    const finalTime = videoDuration || 0;
                    const finalDuration = videoDuration || 100;
                    updateProgress(finalTime, true, finalDuration);
                  }
                } catch (error) {
                  console.error('Erreur lors de la finalisation de la vidéo:', error);
                }
              }}
              onError={(e) => {
                console.error('Erreur de lecture vidéo:', e);
                // Ne pas afficher d'alerte à l'utilisateur, juste logger l'erreur
              }}
            >
              <source
                src={lesson.video_filename 
                  ? `${API}/lessons/${lesson.id}/video?token=${localStorage.getItem('token')}`
                  : `data:${lesson.video_type};base64,${lesson.video_data}`
                }
                type={lesson.video_type}
              />
              Votre navigateur ne supporte pas la lecture vidéo.
            </video>
            
            {/* Overlay de statut de lecture */}
            {!isPlaying && videoDuration > 0 && (
              <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-40 pointer-events-none">
                <div className="w-16 h-16 bg-white bg-opacity-90 rounded-full flex items-center justify-center">
                  <div className="w-0 h-0 border-l-[16px] border-l-gray-800 border-t-[12px] border-t-transparent border-b-[12px] border-b-transparent ml-1"></div>
                </div>
              </div>
            )}
          </div>
          
          {/* Informations de la vidéo */}
          <div className="mt-3 flex justify-between items-center text-sm text-gray-600">
            <div className="flex items-center space-x-4">
              {lesson.video_size && (
                <span className="flex items-center space-x-1">
                  <span>📁</span>
                  <span>{(lesson.video_size / (1024 * 1024)).toFixed(1)} MB</span>
                </span>
              )}
              {videoDuration > 0 && (
                <span className="flex items-center space-x-1">
                  <span>⏱️</span>
                  <span>{Math.floor(videoDuration / 60)}:{(videoDuration % 60).toFixed(0).padStart(2, '0')}</span>
                </span>
              )}
            </div>
            
            {/* Indicateur de progression pour les étudiants */}
            {user?.role === 'student' && videoDuration > 0 && (
              <div className="flex items-center space-x-2">
                <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
                    style={{ width: `${(currentTime / videoDuration) * 100}%` }}
                  />
                </div>
                <span className="text-xs font-medium">
                  {Math.round((currentTime / videoDuration) * 100)}%
                </span>
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* Action buttons */}
      <div className="flex space-x-3 mb-4">
        {user?.role === 'student' && (
          <>
            {!isCompleted ? (
              <button
                onClick={handleMarkComplete}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200 text-sm flex items-center space-x-2"
              >
                <span>✓</span>
                <span>Marquer comme terminé</span>
              </button>
            ) : (
              <div className="bg-green-100 text-green-800 px-4 py-2 rounded-lg text-sm flex items-center space-x-2">
                <span>✅</span>
                <span>Terminé</span>
              </div>
            )}
          </>
        )}
        
        <button
          onClick={handleShowComments}
          data-action="toggle-comments"
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition duration-200 text-sm"
        >
          {showComments ? 'Masquer' : 'Voir'} les commentaires
        </button>
        
        {/* PDF Support Buttons */}
        {user?.role === 'teacher' && !pdfSupport && (
          <button
            onClick={handlePDFUpload}
            className="bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 transition duration-200 text-sm flex items-center space-x-2"
            title="Ajouter un support PDF"
          >
            <span>📄</span>
            <span>Ajouter PDF</span>
          </button>
        )}
        
        {pdfSupport && (
          <>
            <button
              onClick={handleDownloadPDF}
              className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200 text-sm flex items-center space-x-2"
              title={`Télécharger ${pdfSupport.display_name}`}
            >
              <span>📄</span>
              <span>Télécharger PDF</span>
            </button>
            
            {user?.role === 'teacher' && (
              <button
                onClick={handleDeletePDF}
                className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition duration-200 text-sm flex items-center space-x-2"
                title={`Supprimer ${pdfSupport.display_name}`}
              >
                <span>🗑️</span>
                <span>Supprimer PDF</span>
              </button>
            )}
          </>
        )}
        
        {user?.role === 'admin' && pdfSupport && (
          <button
            onClick={handleDeletePDF}
            className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition duration-200 text-sm flex items-center space-x-2"
            title={`[Admin] Supprimer ${pdfSupport.display_name}`}
          >
            <span>🗑️</span>
            <span>Admin: Supprimer PDF</span>
          </button>
        )}
        
        {user?.role === 'teacher' && !quiz && (
          <CreateQuizModal lessonId={lesson.id} onQuizCreated={fetchQuiz} />
        )}
        
        {quiz && (
          <button
            onClick={handleShowQuiz}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition duration-200 text-sm"
          >
            {showQuiz ? 'Masquer le quiz' : `${user?.role === 'teacher' ? 'Voir le quiz' : 'Faire le quiz'}`}
          </button>
        )}
      </div>
      
      {user?.role === 'student' && isCompleted && (
        <div className="flex items-center text-green-600 text-sm mb-4">
          <span>✓ Chapitre terminé</span>
          {quiz && (
            <span className="ml-4 text-blue-600">
              🎯 Quiz disponible ci-dessous
            </span>
          )}
        </div>
      )}

      {/* Affichage automatique du quiz à la fin du chapitre pour les étudiants */}
      {user?.role === 'student' && quiz && isCompleted && !showQuiz && (
        <div className="border-t pt-4 mb-4">
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
            <h5 className="font-medium text-purple-900 mb-2">🎯 Quiz disponible !</h5>
            <p className="text-sm text-purple-700 mb-3">
              Vous avez terminé ce chapitre. Testez vos connaissances avec le quiz !
            </p>
            <button
              onClick={handleShowQuiz}
              className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition duration-200 text-sm"
            >
              Commencer le quiz
            </button>
          </div>
        </div>
      )}
      
      {/* PDF Support Information */}
      {pdfSupport && (
        <div className="mt-3 p-3 bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="text-green-600">📄</span>
              <div>
                <div className="text-sm font-medium text-green-800">
                  Support PDF : {pdfSupport.display_name}
                </div>
                <div className="text-xs text-green-600">
                  Ajouté le {new Date(pdfSupport.upload_date).toLocaleDateString('fr-FR')}
                  {pdfSupport.teacher_name && ` par ${pdfSupport.teacher_name}`}
                  {pdfSupport.file_size && ` • ${Math.round(pdfSupport.file_size / 1024)} KB`}
                </div>
              </div>
            </div>
            <button
              onClick={handleDownloadPDF}
              className="text-green-700 hover:text-green-900 text-sm font-medium"
            >
              Télécharger
            </button>
          </div>
        </div>
      )}
      
      {loadingPDF && (
        <div className="mt-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
          <div className="flex items-center space-x-2 text-sm text-gray-600">
            <span>⏳</span>
            <span>Chargement du support PDF...</span>
          </div>
        </div>
      )}


      {/* Advanced Comments Section */}
      {showComments && (
        <AdvancedCommentsSection 
          lessonId={lesson.id} 
          onClose={() => setShowComments(false)}
        />
      )}

      {/* Quiz Section */}
      {showQuiz && quiz && (
        <QuizComponent 
          quiz={quiz} 
          attempts={quizAttempts} 
          lessonId={lesson.id}
          onAttemptComplete={fetchQuizAttempts}
        />
      )}
    </div>
  );
};

const QuizComponent = ({ quiz, attempts, lessonId, onAttemptComplete }) => {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [showResults, setShowResults] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showTeacherView, setShowTeacherView] = useState(false);
  const { user } = useAuth();

  const currentQuestion = quiz.questions[currentQuestionIndex];
  const isLastQuestion = currentQuestionIndex === quiz.questions.length - 1;
  const hasAttempted = attempts.length > 0;
  const bestAttempt = attempts.length > 0 
    ? attempts.reduce((best, current) => current.percentage > best.percentage ? current : best)
    : null;

  // Pour les professeurs, afficher la vue des réponses par défaut
  useEffect(() => {
    if (user?.role === 'teacher') {
      setShowTeacherView(true);
    }
  }, [user]);

  // Vue quiz pour les professeurs
  if (user?.role === 'teacher' && !showTeacherView) {
    return (
      <div className="border-t pt-4">
        <div className="flex justify-between items-center mb-4">
          <h5 className="font-medium text-gray-900">{quiz.title}</h5>
          <div className="flex space-x-3">
            <EditQuizModal 
              lessonId={lessonId} 
              existingQuiz={quiz}
              onQuizUpdated={onAttemptComplete}
            />
            <button
              onClick={() => setShowTeacherView(true)}
              className="text-purple-600 hover:text-purple-800 text-sm font-medium"
            >
              Voir les réponses des étudiants
            </button>
          </div>
        </div>
        
        <div className="space-y-6">
          {quiz.questions.map((question, index) => (
            <div key={index} className="border border-gray-200 rounded-lg p-4">
              <h6 className="font-medium text-gray-900 mb-3">
                Question {index + 1}: {question.question}
              </h6>
              
              <div className="space-y-2">
                {question.options.map((option, optionIndex) => (
                  <div 
                    key={optionIndex} 
                    className={`flex items-center p-2 rounded ${
                      option === question.correct_answer 
                        ? 'bg-green-100 border-2 border-green-300' 
                        : 'bg-gray-50'
                    }`}
                  >
                    <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center mr-3 text-sm ${
                      option === question.correct_answer
                        ? 'bg-green-500 border-green-500 text-white'
                        : 'border-gray-300'
                    }`}>
                      {option === question.correct_answer ? '✓' : String.fromCharCode(65 + optionIndex)}
                    </span>
                    <span className={option === question.correct_answer ? 'font-medium text-green-800' : ''}>
                      {option}
                    </span>
                    {option === question.correct_answer && (
                      <span className="ml-auto text-xs text-green-600 font-medium">Bonne réponse</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        
        <div className="mt-4 text-sm text-gray-500">
          Total: {quiz.questions.length} questions
        </div>
      </div>
    );
  }

  const handleAnswerSelect = (answer) => {
    setAnswers({
      ...answers,
      [currentQuestionIndex]: answer
    });
  };

  const handleNext = () => {
    if (!isLastQuestion) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const formattedAnswers = quiz.questions.map((question, index) => ({
        question_id: index,
        answer: answers[index] || null
      }));

      await axios.post(`${API}/lessons/${lessonId}/quiz/attempt`, formattedAnswers);
      setShowResults(true);
      onAttemptComplete();
    } catch (error) {
      console.error('Failed to submit quiz:', error);
      alert('Erreur lors de la soumission du quiz');
    } finally {
      setSubmitting(false);
    }
  };

  const resetQuiz = () => {
    setCurrentQuestionIndex(0);
    setAnswers({});
    setShowResults(false);
  };

  // Vue pour les professeurs - Réponses des étudiants
  if (user?.role === 'teacher' && showTeacherView) {
    return (
      <div className="border-t pt-4">
        <div className="flex justify-between items-center mb-4">
          <h5 className="font-medium text-gray-900">📊 Résultats du Quiz : {quiz.title}</h5>
          <button
            onClick={() => setShowTeacherView(false)}
            className="text-blue-600 hover:text-blue-800 text-sm font-medium"
          >
            Voir le quiz
          </button>
        </div>
        
        {attempts.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <p>Aucune tentative de quiz pour le moment.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Statistiques générales */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-blue-50 rounded-lg p-4">
                <h6 className="font-medium text-blue-800">Total Tentatives</h6>
                <p className="text-2xl font-bold text-blue-900">{attempts.length}</p>
              </div>
              <div className="bg-green-50 rounded-lg p-4">
                <h6 className="font-medium text-green-800">Score Moyen</h6>
                <p className="text-2xl font-bold text-green-900">
                  {Math.round(attempts.reduce((sum, a) => sum + a.percentage, 0) / attempts.length)}%
                </p>
              </div>
              <div className="bg-purple-50 rounded-lg p-4">
                <h6 className="font-medium text-purple-800">Meilleur Score</h6>
                <p className="text-2xl font-bold text-purple-900">
                  {Math.max(...attempts.map(a => a.percentage))}%
                </p>
              </div>
            </div>

            {/* Détail des tentatives */}
            <div>
              <h6 className="font-medium text-gray-900 mb-3">Détail des Réponses</h6>
              <div className="space-y-4">
                {attempts.map((attempt, attemptIndex) => (
                  <div key={attempt.id} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex justify-between items-center mb-3">
                      <h6 className="font-medium">
                        {attempt.student_name || `Étudiant #${attemptIndex + 1}`}
                      </h6>
                      <div className="text-right">
                        <span className="text-lg font-bold text-blue-600">
                          {attempt.score}/{attempt.max_score} ({Math.round(attempt.percentage)}%)
                        </span>
                        <div className="text-xs text-gray-500">
                          {new Date(attempt.completed_at).toLocaleString('fr-FR')}
                        </div>
                      </div>
                    </div>
                    
                    {/* Réponses détaillées */}
                    <div className="space-y-3">
                      {quiz.questions.map((question, qIndex) => {
                        const studentAnswer = attempt.answers[qIndex]?.answer;
                        const isCorrect = studentAnswer === question.correct_answer;
                        
                        return (
                          <div key={qIndex} className="bg-gray-50 rounded-lg p-3">
                            <div className="flex items-start justify-between mb-2">
                              <h6 className="font-medium text-sm">Q{qIndex + 1}: {question.question}</h6>
                              <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                                isCorrect ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                              }`}>
                                {isCorrect ? '✓ Correct' : '✗ Incorrect'}
                              </span>
                            </div>
                            <div className="text-sm">
                              <div className="mb-1">
                                <span className="font-medium">Réponse étudiant:</span>
                                <span className={`ml-2 ${isCorrect ? 'text-green-600' : 'text-red-600'}`}>
                                  {studentAnswer || 'Pas de réponse'}
                                </span>
                              </div>
                              {!isCorrect && (
                                <div>
                                  <span className="font-medium">Bonne réponse:</span>
                                  <span className="ml-2 text-green-600">{question.correct_answer}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (showResults && hasAttempted) {
    const latestAttempt = attempts[attempts.length - 1];
    return (
      <div className="border-t pt-4">
        <h5 className="font-medium text-gray-900 mb-3">Résultats du Quiz</h5>
        
        <div className="bg-blue-50 p-4 rounded-lg mb-4">
          <div className="flex justify-between items-center mb-2">
            <span className="font-medium">Dernière tentative:</span>
            <span className="text-lg font-bold text-blue-600">
              {latestAttempt.score}/{latestAttempt.max_score} ({Math.round(latestAttempt.percentage)}%)
            </span>
          </div>
          
          {bestAttempt && bestAttempt.id !== latestAttempt.id && (
            <div className="flex justify-between items-center">
              <span className="font-medium">Meilleur score:</span>
              <span className="text-lg font-bold text-green-600">
                {bestAttempt.score}/{bestAttempt.max_score} ({Math.round(bestAttempt.percentage)}%)
              </span>
            </div>
          )}
        </div>

        <div className="space-y-2 mb-4">
          <h6 className="font-medium">Historique des tentatives:</h6>
          {attempts.map((attempt, index) => (
            <div key={attempt.id} className="flex justify-between items-center text-sm bg-gray-50 p-2 rounded">
              <span>Tentative #{index + 1}</span>
              <span className="font-medium">
                {attempt.score}/{attempt.max_score} ({Math.round(attempt.percentage)}%)
              </span>
              <span className="text-gray-500">
                {new Date(attempt.completed_at).toLocaleString('fr-FR')}
              </span>
            </div>
          ))}
        </div>

        <button
          onClick={resetQuiz}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition duration-200 text-sm"
        >
          Refaire le quiz
        </button>
      </div>
    );
  }

  return (
    <div className="border-t pt-4">
      <h5 className="font-medium text-gray-900 mb-3">{quiz.title}</h5>
      
      {hasAttempted && (
        <div className="bg-yellow-50 p-3 rounded-lg mb-4">
          <p className="text-sm text-yellow-800">
            Vous avez déjà fait ce quiz. Meilleur score: {bestAttempt.score}/{bestAttempt.max_score} ({Math.round(bestAttempt.percentage)}%)
          </p>
        </div>
      )}

      <div className="mb-4">
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm text-gray-600">
            Question {currentQuestionIndex + 1} sur {quiz.questions.length}
          </span>
          <div className="w-48 bg-gray-200 rounded-full h-2">
            <div 
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${((currentQuestionIndex + 1) / quiz.questions.length) * 100}%` }}
            ></div>
          </div>
        </div>
        
        <h6 className="font-medium text-gray-900 mb-3">{currentQuestion.question}</h6>
        
        <div className="space-y-2">
          {currentQuestion.options.map((option, index) => (
            <label key={index} className="flex items-center cursor-pointer">
              <input
                type="radio"
                name={`question-${currentQuestionIndex}`}
                value={option}
                checked={answers[currentQuestionIndex] === option}
                onChange={() => handleAnswerSelect(option)}
                className="mr-3"
              />
              <span className="text-sm">{option}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex justify-between">
        <button
          onClick={handlePrevious}
          disabled={currentQuestionIndex === 0}
          className="bg-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-400 transition duration-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Précédent
        </button>
        
        {isLastQuestion ? (
          <button
            onClick={handleSubmit}
            disabled={submitting || Object.keys(answers).length !== quiz.questions.length}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Soumission...' : 'Terminer le quiz'}
          </button>
        ) : (
          <button
            onClick={handleNext}
            disabled={!answers[currentQuestionIndex]}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition duration-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Suivant
          </button>
        )}
      </div>
    </div>
  );
};

const CreateCourseModal = ({ onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/courses`, formData);
      onSuccess();
    } catch (error) {
      console.error('Failed to create course:', error);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Créer un nouveau cours</h2>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre du cours
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              rows="4"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
            >
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const CreateChapterModal = ({ courseId, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    order: 1
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    setIsSubmitting(true);
    try {
      await axios.post(`${API}/courses/${courseId}/chapters`, formData);
      onSuccess();
    } catch (error) {
      console.error('Failed to create chapter:', error);
      alert('Erreur lors de la création du chapitre');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">Nouveau chapitre</h2>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre du chapitre
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows={3}
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Ordre d'affichage
            </label>
            <input
              type="number"
              value={formData.order}
              onChange={(e) => setFormData({...formData, order: parseInt(e.target.value) || 1})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              min="1"
              required
            />
          </div>
          
          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white py-2 px-4 rounded-lg transition duration-200 font-medium"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Création...' : 'Créer le chapitre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const EditChapterModal = ({ chapter, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: chapter.title,
    description: chapter.description,
    order: chapter.order
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    setIsSubmitting(true);
    try {
      await axios.put(`${API}/chapters/${chapter.id}`, formData);
      onSuccess();
    } catch (error) {
      console.error('Failed to update chapter:', error);
      alert('Erreur lors de la modification du chapitre');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">Modifier le chapitre</h2>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre du chapitre
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows={3}
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Ordre d'affichage
            </label>
            <input
              type="number"
              value={formData.order}
              onChange={(e) => setFormData({...formData, order: parseInt(e.target.value) || 1})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              min="1"
              required
            />
          </div>
          
          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white py-2 px-4 rounded-lg transition duration-200 font-medium"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Modification...' : 'Modifier le chapitre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const CreateLessonModal = ({ chapterId, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    order: 1
  });
  const [videoFile, setVideoFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');

  const handleVideoChange = (e) => {
    const file = e.target.files[0];
    setUploadError('');
    
    if (file) {
      // Validation de la taille (limite à 500MB)
      const maxSize = 500 * 1024 * 1024; // 500MB
      if (file.size > maxSize) {
        setUploadError('Le fichier vidéo ne peut pas dépasser 500MB');
        return;
      }
      
      // Validation du type de fichier
      if (!file.type.startsWith('video/')) {
        setUploadError('Veuillez sélectionner un fichier vidéo valide');
        return;
      }
      
      setVideoFile(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!videoFile) return;

    setUploading(true);
    setUploadProgress(0);
    setUploadError('');
    
    try {
      const formDataToSend = new FormData();
      formDataToSend.append('title', formData.title);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('order', formData.order);
      formDataToSend.append('video', videoFile);

      await axios.post(`${API}/chapters/${chapterId}/lessons`, formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(percentCompleted);
        }
      });
      onSuccess();
    } catch (error) {
      console.error('Failed to create lesson:', error);
      setUploadError(error.response?.data?.detail || 'Erreur lors du téléchargement de la vidéo');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Ajouter un chapitre</h2>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre du chapitre
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={uploading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              rows="3"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={uploading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Ordre
            </label>
            <input
              type="number"
              value={formData.order}
              onChange={(e) => setFormData({...formData, order: parseInt(e.target.value)})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              min="1"
              required
              disabled={uploading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Vidéo
            </label>
            <input
              type="file"
              onChange={handleVideoChange}
              accept="video/*"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={uploading}
            />
            <div className="text-xs text-gray-500 mt-1">
              Formats supportés: MP4, AVI, MOV, WebM | Taille maximale: 500MB
            </div>
            
            {videoFile && (
              <div className="mt-2 text-sm text-gray-600">
                <div>📹 {videoFile.name}</div>
                <div>📊 {formatFileSize(videoFile.size)}</div>
              </div>
            )}
            
            {uploadError && (
              <div className="mt-2 text-sm text-red-600">
                ⚠️ {uploadError}
              </div>
            )}
          </div>

          {/* Barre de progression */}
          {uploading && (
            <div className="space-y-2">
              <div className="text-sm text-gray-600">
                Téléchargement: {uploadProgress}%
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300" 
                  style={{ width: `${uploadProgress}%` }}
                ></div>
              </div>
            </div>
          )}

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={uploading}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200 disabled:bg-gray-400 disabled:cursor-not-allowed"
              disabled={uploading || !videoFile || !!uploadError}
            >
              {uploading ? `${uploadProgress}%` : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const StatsModal = ({ course, progress, lessons, chapters, onClose }) => {
  const [quizStats, setQuizStats] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchQuizStats();
  }, [course.id]);

  const fetchQuizStats = async () => {
    try {
      const allAttempts = [];
      for (const lesson of lessons) {
        try {
          const response = await axios.get(`${API}/lessons/${lesson.id}/quiz/attempts`);
          allAttempts.push(...response.data.map(attempt => ({
            ...attempt,
            lesson_title: lesson.title
          })));
        } catch (error) {
          // Quiz might not exist for this lesson
        }
      }
      setQuizStats(allAttempts);
    } catch (error) {
      console.error('Failed to fetch quiz stats:', error);
    } finally {
      setLoading(false);
    }
  };

  // Group progress by student
  const studentStats = progress.reduce((acc, prog) => {
    // Skip progress records with invalid data
    if (!prog.student_id || !prog.lesson_id) {
      return acc;
    }
    
    if (!acc[prog.student_id]) {
      acc[prog.student_id] = {
        student_id: prog.student_id,
        student_name: prog.student_name || "Étudiant", // Utiliser le nom fourni par le backend
        lessons: [],
        totalWatchTime: 0,
        completedLessons: 0,
        watchPercentage: 0
      };
    }
    
    acc[prog.student_id].lessons.push(prog);
    acc[prog.student_id].totalWatchTime += prog.watch_time || 0;
    acc[prog.student_id].watchPercentage += prog.watch_percentage || 0;
    if (prog.watched) {
      acc[prog.student_id].completedLessons += 1;
    }
    
    return acc;
  }, {});

  // Add quiz stats to student data
  Object.keys(studentStats).forEach(studentId => {
    const studentQuizzes = quizStats.filter(attempt => attempt.student_id === studentId);
    studentStats[studentId].quizAttempts = studentQuizzes.length;
    studentStats[studentId].averageQuizScore = studentQuizzes.length > 0
      ? studentQuizzes.reduce((sum, attempt) => sum + attempt.percentage, 0) / studentQuizzes.length
      : 0;
  });

  const totalStudents = Object.keys(studentStats).length;
  const totalLessons = lessons.length;
  const totalChapters = chapters ? chapters.length : 0;
  
  // Safe calculation for average completion to avoid division by zero
  const averageCompletion = totalStudents > 0 && totalLessons > 0
    ? Object.values(studentStats).reduce((sum, student) => sum + student.completedLessons, 0) / totalStudents 
    : 0;
    
  const averageWatchTime = totalStudents > 0
    ? Object.values(studentStats).reduce((sum, student) => sum + student.totalWatchTime, 0) / totalStudents
    : 0;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-4xl max-h-[80vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900">Statistiques - {course.title}</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-2xl"
          >
            ×
          </button>
        </div>
        
        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-blue-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-blue-800">Étudiants Inscrits</h3>
            <p className="text-3xl font-bold text-blue-900">{totalStudents}</p>
          </div>
          <div className="bg-green-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-green-800">Chapitres Totaux</h3>
            <p className="text-3xl font-bold text-green-900">{totalChapters}</p>
          </div>
          <div className="bg-indigo-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-indigo-800">Cours Totaux</h3>
            <p className="text-3xl font-bold text-indigo-900">{totalLessons}</p>
          </div>
          <div className="bg-purple-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-purple-800">Completion Moyenne</h3>
            <p className="text-3xl font-bold text-purple-900">
              {totalLessons > 0 ? `${averageCompletion.toFixed(1)}/${totalLessons}` : 'N/A'}
            </p>
          </div>
        </div>
        
        {/* Additional Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <div className="bg-orange-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-orange-800">Temps Moyen</h3>
            <p className="text-3xl font-bold text-orange-900">
              {Math.floor(averageWatchTime / 60)}m {Math.floor(averageWatchTime % 60)}s
            </p>
          </div>
          <div className="bg-teal-50 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-teal-800">Taux de Completion</h3>
            <p className="text-3xl font-bold text-teal-900">
              {totalLessons > 0 ? `${((averageCompletion / totalLessons) * 100).toFixed(1)}%` : 'N/A'}
            </p>
          </div>
        </div>

        {/* Student Progress Details */}
        <div>
          <h3 className="text-xl font-semibold text-gray-900 mb-4">Progression par Étudiant</h3>
          
          {totalStudents === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <p>Aucun étudiant inscrit à ce cours pour le moment.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {Object.values(studentStats).map((student, index) => {
                const completionPercentage = totalLessons > 0 
                  ? (student.completedLessons / totalLessons) * 100 
                  : 0;
                
                return (
                  <div key={student.student_id} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex justify-between items-center mb-2">
                      <h4 className="font-medium text-gray-900">
                        {student.student_name}
                      </h4>
                      <div className="text-right">
                        <span className="text-sm text-gray-600">
                          {student.completedLessons}/{totalLessons} cours terminés
                        </span>
                        <div className="text-xs text-gray-500">
                          Temps total: {Math.floor(student.totalWatchTime / 60)}m {Math.floor(student.totalWatchTime % 60)}s
                        </div>
                        {student.quizAttempts > 0 && (
                          <div className="text-xs text-blue-600">
                            Quiz: {student.averageQuizScore.toFixed(1)}% (moyenne)
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {/* Progress bar */}
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div 
                        className="bg-green-600 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${completionPercentage}%` }}
                      ></div>
                    </div>
                    <div className="text-right text-xs text-gray-500 mt-1">
                      {completionPercentage.toFixed(1)}% terminé
                    </div>
                    
                    {/* Individual lesson progress */}
                    <div className="mt-3">
                      <details className="cursor-pointer">
                        <summary className="text-sm text-blue-600 hover:text-blue-800">
                          Voir le détail des chapitres
                        </summary>
                        <div className="mt-2 space-y-1">
                          {lessons.map(lesson => {
                            const lessonProgress = student.lessons.find(l => l.lesson_id === lesson.id);
                            return (
                              <div key={lesson.id} className="flex justify-between text-xs">
                                <span>{lesson.title}</span>
                                <span className={`px-2 py-1 rounded ${
                                  lessonProgress?.watched 
                                    ? 'bg-green-100 text-green-800' 
                                    : 'bg-gray-100 text-gray-600'
                                }`}>
                                  {lessonProgress?.watched ? '✓ Terminé' : 
                                   lessonProgress?.watch_time > 0 ? `${Math.floor(lessonProgress.watch_time)}s` : 'Non commencé'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end mt-6">
          <button
            onClick={onClose}
            className="bg-gray-600 text-white px-6 py-2 rounded-lg hover:bg-gray-700 transition duration-200"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

const EditCourseModal = ({ course, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: course.title,
    description: course.description
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await axios.put(`${API}/courses/${course.id}`, formData);
      onSuccess();
    } catch (error) {
      console.error('Failed to update course:', error);
      alert('Erreur lors de la mise à jour du cours');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Modifier le cours</h2>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre du cours
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
              rows="4"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={loading}
            />
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={loading}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
              disabled={loading}
            >
              {loading ? 'Mise à jour...' : 'Mettre à jour'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Chargement...</p>
        </div>
      </div>
    );
  }

  return user ? children : <Navigate to="/login" />;
};

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/" element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            } />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </div>
  );
}

const CreateQuizModal = ({ lessonId, onQuizCreated }) => {
  const [showModal, setShowModal] = useState(false);
  const [quizData, setQuizData] = useState({
    title: '',
    questions: [
      {
        question: '',
        options: ['', '', '', ''],
        correct_answer: ''
      }
    ]
  });
  const [saving, setSaving] = useState(false);

  const addQuestion = () => {
    setQuizData({
      ...quizData,
      questions: [
        ...quizData.questions,
        {
          question: '',
          options: ['', '', '', ''],
          correct_answer: ''
        }
      ]
    });
  };

  const removeQuestion = (index) => {
    const newQuestions = quizData.questions.filter((_, i) => i !== index);
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const updateQuestion = (index, field, value) => {
    const newQuestions = [...quizData.questions];
    newQuestions[index] = {
      ...newQuestions[index],
      [field]: value
    };
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const updateOption = (questionIndex, optionIndex, value) => {
    const newQuestions = [...quizData.questions];
    newQuestions[questionIndex].options[optionIndex] = value;
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      await axios.post(`${API}/lessons/${lessonId}/quiz`, quizData);
      setShowModal(false);
      setQuizData({
        title: '',
        questions: [
          {
            question: '',
            options: ['', '', '', ''],
            correct_answer: ''
          }
        ]
      });
      onQuizCreated();
    } catch (error) {
      console.error('Failed to create quiz:', error);
      alert('Erreur lors de la création du quiz');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 transition duration-200 text-sm"
      >
        Créer un quiz
      </button>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Créer un quiz</h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Titre du quiz
                </label>
                <input
                  type="text"
                  value={quizData.title}
                  onChange={(e) => setQuizData({...quizData, title: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-medium text-gray-900">Questions</h3>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200 text-sm"
                  >
                    Ajouter une question
                  </button>
                </div>

                {quizData.questions.map((question, questionIndex) => (
                  <div key={questionIndex} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex justify-between items-start mb-3">
                      <h4 className="font-medium text-gray-900">Question {questionIndex + 1}</h4>
                      {quizData.questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeQuestion(questionIndex)}
                          className="text-red-600 hover:text-red-800 text-sm"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Question
                        </label>
                        <textarea
                          value={question.question}
                          onChange={(e) => updateQuestion(questionIndex, 'question', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                          rows="3"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Options de réponse
                        </label>
                        <div className="space-y-2">
                          {question.options.map((option, optionIndex) => (
                            <div key={optionIndex} className="flex items-center space-x-3">
                              <input
                                type="radio"
                                name={`correct-${questionIndex}`}
                                checked={question.correct_answer === option}
                                onChange={() => updateQuestion(questionIndex, 'correct_answer', option)}
                                className="text-blue-600"
                              />
                              <input
                                type="text"
                                value={option}
                                onChange={(e) => updateOption(questionIndex, optionIndex, e.target.value)}
                                placeholder={`Option ${optionIndex + 1}`}
                                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                required
                              />
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Cochez la bonne réponse à gauche
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex space-x-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
                  disabled={saving}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
                  disabled={saving}
                >
                  {saving ? 'Création...' : 'Créer le quiz'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

const EditLessonModal = ({ lesson, onLessonUpdated }) => {
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    title: lesson.title,
    description: lesson.description,
    order: lesson.order
  });
  const [videoFile, setVideoFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setUploading(true);
    
    try {
      const formDataToSend = new FormData();
      formDataToSend.append('title', formData.title);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('order', formData.order);
      
      if (videoFile) {
        formDataToSend.append('video', videoFile);
      }

      await axios.put(`${API}/lessons/${lesson.id}`, formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      
      setShowModal(false);
      setVideoFile(null);
      if (onLessonUpdated) {
        onLessonUpdated();
      }
    } catch (error) {
      console.error('Failed to update lesson:', error);
      alert('Erreur lors de la mise à jour du chapitre');
    } finally {
      setUploading(false);
    }
  };

  const handleClose = () => {
    setShowModal(false);
    setFormData({
      title: lesson.title,
      description: lesson.description,
      order: lesson.order
    });
    setVideoFile(null);
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="text-blue-600 hover:text-blue-800 text-sm font-medium"
      >
        Modifier
      </button>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold text-gray-900">Modifier le chapitre</h2>
              <button
                onClick={handleClose}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Titre du chapitre
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({...formData, title: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                  disabled={uploading}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  rows="3"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                  disabled={uploading}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Ordre
                </label>
                <input
                  type="number"
                  value={formData.order}
                  onChange={(e) => setFormData({...formData, order: parseInt(e.target.value)})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  min="1"
                  required
                  disabled={uploading}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Nouvelle vidéo (optionnel)
                </label>
                <input
                  type="file"
                  onChange={(e) => setVideoFile(e.target.files[0])}
                  accept="video/*"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={uploading}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Laissez vide pour conserver la vidéo actuelle
                </p>
              </div>

              <div className="flex space-x-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
                  disabled={uploading}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
                  disabled={uploading}
                >
                  {uploading ? 'Mise à jour...' : 'Mettre à jour'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

const EditQuizModal = ({ lessonId, existingQuiz, onQuizUpdated }) => {
  const [showModal, setShowModal] = useState(false);
  const [quizData, setQuizData] = useState({
    title: existingQuiz?.title || '',
    questions: existingQuiz?.questions || [
      {
        question: '',
        options: ['', '', '', ''],
        correct_answer: ''
      }
    ]
  });
  const [saving, setSaving] = useState(false);

  // Reset form data when existingQuiz changes
  useEffect(() => {
    if (existingQuiz) {
      setQuizData({
        title: existingQuiz.title,
        questions: existingQuiz.questions
      });
    }
  }, [existingQuiz]);

  const addQuestion = () => {
    setQuizData({
      ...quizData,
      questions: [
        ...quizData.questions,
        {
          question: '',
          options: ['', '', '', ''],
          correct_answer: ''
        }
      ]
    });
  };

  const removeQuestion = (index) => {
    const newQuestions = quizData.questions.filter((_, i) => i !== index);
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const updateQuestion = (index, field, value) => {
    const newQuestions = [...quizData.questions];
    newQuestions[index] = {
      ...newQuestions[index],
      [field]: value
    };
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const updateOption = (questionIndex, optionIndex, value) => {
    const newQuestions = [...quizData.questions];
    newQuestions[questionIndex].options[optionIndex] = value;
    setQuizData({
      ...quizData,
      questions: newQuestions
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      await axios.put(`${API}/lessons/${lessonId}/quiz`, quizData);
      setShowModal(false);
      onQuizUpdated();
    } catch (error) {
      console.error('Failed to update quiz:', error);
      alert('Erreur lors de la mise à jour du quiz');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setShowModal(false);
    // Reset to original data
    if (existingQuiz) {
      setQuizData({
        title: existingQuiz.title,
        questions: existingQuiz.questions
      });
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="text-blue-600 hover:text-blue-800 text-sm font-medium"
      >
        Modifier le quiz
      </button>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Modifier le quiz</h2>
              <button
                onClick={handleClose}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Titre du quiz
                </label>
                <input
                  type="text"
                  value={quizData.title}
                  onChange={(e) => setQuizData({...quizData, title: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                  disabled={saving}
                />
              </div>

              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-medium text-gray-900">Questions</h3>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200 text-sm"
                    disabled={saving}
                  >
                    Ajouter une question
                  </button>
                </div>

                {quizData.questions.map((question, questionIndex) => (
                  <div key={questionIndex} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex justify-between items-start mb-3">
                      <h4 className="font-medium text-gray-900">Question {questionIndex + 1}</h4>
                      {quizData.questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeQuestion(questionIndex)}
                          className="text-red-600 hover:text-red-800 text-sm"
                          disabled={saving}
                        >
                          Supprimer
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Question
                        </label>
                        <textarea
                          value={question.question}
                          onChange={(e) => updateQuestion(questionIndex, 'question', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                          rows="3"
                          required
                          disabled={saving}
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Options de réponse
                        </label>
                        <div className="space-y-2">
                          {question.options.map((option, optionIndex) => (
                            <div key={optionIndex} className="flex items-center space-x-3">
                              <input
                                type="radio"
                                name={`correct-${questionIndex}`}
                                checked={question.correct_answer === option}
                                onChange={() => updateQuestion(questionIndex, 'correct_answer', option)}
                                className="text-blue-600"
                                disabled={saving}
                              />
                              <input
                                type="text"
                                value={option}
                                onChange={(e) => updateOption(questionIndex, optionIndex, e.target.value)}
                                placeholder={`Option ${optionIndex + 1}`}
                                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                required
                                disabled={saving}
                              />
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Cochez la bonne réponse à gauche
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex space-x-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
                  disabled={saving}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
                  disabled={saving}
                >
                  {saving ? 'Mise à jour...' : 'Mettre à jour le quiz'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

const ForgotPasswordModal = ({ onClose }) => {
  const [step, setStep] = useState(1); // 1: Email, 2: Code + Nouveau mot de passe
  const [email, setEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      const response = await axios.post(`${API}/auth/forgot-password`, { email });
      setMessage('📧 Un code de réinitialisation a été envoyé à votre email.');
      setStep(2);
    } catch (error) {
      setMessage(error.response?.data?.detail || 'Erreur lors de l\'envoi du code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    
    if (newPassword !== confirmPassword) {
      setMessage('❌ Les mots de passe ne correspondent pas.');
      return;
    }

    if (newPassword.length < 6) {
      setMessage('❌ Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      await axios.post(`${API}/auth/reset-password`, {
        email,
        reset_code: resetCode,
        new_password: newPassword
      });
      
      setMessage('✅ Mot de passe réinitialisé avec succès ! Vous pouvez maintenant vous connecter.');
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (error) {
      setMessage(error.response?.data?.detail || 'Erreur lors de la réinitialisation.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 w-full max-w-md">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900">
            {step === 1 ? 'Mot de passe oublié' : 'Nouveau mot de passe'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-2xl"
          >
            ×
          </button>
        </div>

        {message && (
          <div className={`mb-4 p-3 rounded-lg text-sm ${
            message.includes('✅') || message.includes('📧') 
              ? 'bg-green-100 text-green-700' 
              : 'bg-red-100 text-red-700'
          }`}>
            {message}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestReset} className="space-y-6">
            <div>
              <p className="text-gray-600 mb-4">
                Entrez votre adresse email pour recevoir un code de réinitialisation.
              </p>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Adresse email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="votre@email.com"
                required
                disabled={loading}
              />
            </div>

            <div className="flex space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
                disabled={loading}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition duration-200"
                disabled={loading}
              >
                {loading ? 'Envoi...' : 'Envoyer le code'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-6">
            <div>
              <p className="text-gray-600 mb-4">
                Entrez le code reçu par email et votre nouveau mot de passe.
              </p>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Code de réinitialisation
                  </label>
                  <input
                    type="text"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="123456"
                    required
                    disabled={loading}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Nouveau mot de passe
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                      disabled={loading}
                      minLength="6"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700 transition duration-200"
                      title={showNewPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      disabled={loading}
                    >
                      {showNewPassword ? (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L8.05 8.05m1.828 1.828L12 12m0 0l2.122 2.122M12 12l2.122-2.122m2.122 2.122L18.95 18.95M9.878 9.878l1.122 1.122" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Confirmer le mot de passe
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                      disabled={loading}
                      minLength="6"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700 transition duration-200"
                      title={showConfirmPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      disabled={loading}
                    >
                      {showConfirmPassword ? (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L8.05 8.05m1.828 1.828L12 12m0 0l2.122 2.122M12 12l2.122-2.122m2.122 2.122L18.95 18.95M9.878 9.878l1.122 1.122" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex space-x-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
                disabled={loading}
              >
                Retour
              </button>
              <button
                type="submit"
                className="flex-1 bg-green-600 text-white py-2 px-4 rounded-lg hover:bg-green-700 transition duration-200"
                disabled={loading}
              >
                {loading ? 'Réinitialisation...' : 'Réinitialiser'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

// Composant modal pour ajouter un rôle
const AddRoleModal = ({ conflictData, formData, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const { addRole } = useAuth();

  const handleAddRole = async () => {
    setLoading(true);
    setMessage('');

    const result = await addRole(formData.email, formData.password, formData.role);
    
    if (result.success) {
      onSuccess();
    } else {
      setMessage(result.error);
    }
    setLoading(false);
  };

  const roleNames = {
    student: 'Étudiant',
    teacher: 'Professeur',
    admin: 'Administrateur'
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">
          Compte existant détecté
        </h2>
        
        <div className="mb-6">
          <p className="text-gray-600 mb-4">
            Un compte existe déjà avec l'email <strong>{formData.email}</strong>
          </p>
          
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <h3 className="font-semibold text-blue-800 mb-2">Rôles actuels :</h3>
            <div className="flex flex-wrap gap-2">
              {conflictData.existing_roles.map((role, index) => (
                <span 
                  key={index}
                  className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm font-medium"
                >
                  {roleNames[role]}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <h3 className="font-semibold text-green-800 mb-2">Nouveau rôle à ajouter :</h3>
            <span className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium">
              {roleNames[conflictData.new_role]}
            </span>
          </div>

          <p className="text-sm text-gray-500">
            Voulez-vous ajouter le rôle <strong>{roleNames[conflictData.new_role]}</strong> à votre compte existant ?
          </p>
        </div>

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-red-100 text-red-700">
            {message}
          </div>
        )}

        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
            disabled={loading}
          >
            Annuler
          </button>
          <button
            onClick={handleAddRole}
            className="flex-1 bg-orange-500 text-white py-2 px-4 rounded-lg hover:bg-orange-600 transition duration-200"
            disabled={loading}
          >
            {loading ? 'Ajout en cours...' : 'Ajouter le rôle'}
          </button>
        </div>
      </div>
    </div>
  );
};

// Composant de tableau de bord administrateur
const AdminDashboard = ({ user }) => {
  const { logout } = useAuth(); // Ajout de l'accès à la fonction logout
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [courses, setCourses] = useState([]);
  const [pendingTeachers, setPendingTeachers] = useState([]);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [userToEdit, setUserToEdit] = useState(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showRejectionModal, setShowRejectionModal] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filteredUsers, setFilteredUsers] = useState([]);
  
  // New states for course viewing functionality
  const [showCourseViewModal, setShowCourseViewModal] = useState(false);
  const [courseToView, setCourseToView] = useState(null);
  const [courseSearchTerm, setCourseSearchTerm] = useState('');
  const [filteredCourses, setFilteredCourses] = useState([]);

  // Freemium states for admin
  const [pendingPayments, setPendingPayments] = useState([]);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [paymentAction, setPaymentAction] = useState(''); // 'approve' or 'reject'
  const [adminNotes, setAdminNotes] = useState('');
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [courseToPrice, setCourseToPrice] = useState(null);

  // PDF Support states for admin
  const [allPDFSupports, setAllPDFSupports] = useState([]);

  // Final Evaluation states for admin
  const [finalEvaluations, setFinalEvaluations] = useState([]);
  const [evaluationStatistics, setEvaluationStatistics] = useState(null);
  const [loadingEvaluations, setLoadingEvaluations] = useState(false);

  // PDF Support states
  const [showPDFUploadModal, setShowPDFUploadModal] = useState(false);
  const [selectedLessonForPDF, setSelectedLessonForPDF] = useState(null);
  const [showPDFListModal, setShowPDFListModal] = useState(false);
  const [coursePDFs, setCoursePDFs] = useState(null);
  const [loadingPDFs, setLoadingPDFs] = useState(false);

  useEffect(() => {
    if (user?.role === 'admin') {
      fetchAdminData();
    }
  }, [user]);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      const [statsRes, usersRes, coursesRes, pendingRes, paymentsRes, pdfsRes, evaluationsRes, evalStatsRes] = await Promise.all([
        axios.get(`${API}/admin/dashboard-stats`),
        axios.get(`${API}/admin/users`),
        axios.get(`${API}/admin/courses`),
        axios.get(`${API}/admin/pending-teachers`),
        axios.get(`${API}/admin/pending-payments`),
        axios.get(`${API}/admin/pdf-supports`),
        axios.get(`${API}/admin/final-evaluations`),
        axios.get(`${API}/admin/evaluation-statistics`)
      ]);
      
      setStats(statsRes.data);
      setUsers(usersRes.data);
      setFilteredUsers(usersRes.data); // Initialiser les utilisateurs filtrés
      setCourses(coursesRes.data);
      setPendingTeachers(pendingRes.data);
      setPendingPayments(paymentsRes.data);
      setAllPDFSupports(pdfsRes.data);
      setFinalEvaluations(evaluationsRes.data);
      setEvaluationStatistics(evalStatsRes.data);
    } catch (error) {
      console.error('Error fetching admin data:', error);
      if (error.response?.status !== 404) {
        // Ignore 404 for payments if endpoint doesn't exist yet
      }
    } finally {
      setLoading(false);
    }
  };

  // Effet pour filtrer les utilisateurs selon le terme de recherche
  useEffect(() => {
    if (!searchTerm.trim()) {
      setFilteredUsers(users);
    } else {
      const filtered = users.filter(user => {
        // Sécuriser les valeurs avec des fallbacks pour éviter les erreurs toLowerCase
        const firstName = user.first_name || '';
        const lastName = user.name || '';
        const email = user.email || '';
        const role = user.role || '';
        
        const fullName = `${firstName} ${lastName}`.toLowerCase();
        const searchLower = searchTerm.toLowerCase();
        
        return (
          fullName.includes(searchLower) ||
          lastName.toLowerCase().includes(searchLower) ||
          firstName.toLowerCase().includes(searchLower) ||
          email.toLowerCase().includes(searchLower) ||
          role.toLowerCase().includes(searchLower)
        );
      });
      setFilteredUsers(filtered);
    }
  }, [searchTerm, users]);

  // Fonction pour effacer la recherche
  const clearSearch = () => {
    setSearchTerm('');
  };

  const deleteUser = async (userId, userName) => {
    if (window.confirm(`Êtes-vous sûr de vouloir supprimer l'utilisateur "${userName}" ? Cette action est irréversible.`)) {
      try {
        await axios.delete(`${API}/admin/users/${userId}`);
        setUsers(users.filter(u => u.id !== userId));
        await fetchAdminData(); // Refresh stats
      } catch (error) {
        console.error('Error deleting user:', error);
        alert('Erreur lors de la suppression de l\'utilisateur');
      }
    }
  };

  const editUser = (user) => {
    setUserToEdit(user);
    setShowEditUserModal(true);
  };

  const approveTeacher = async (teacherId) => {
    try {
      await axios.post(`${API}/admin/approve-teacher/${teacherId}`);
      await fetchAdminData(); // Refresh data
      setShowApprovalModal(false);
      setSelectedTeacher(null);
    } catch (error) {
      console.error('Error approving teacher:', error);
      alert('Erreur lors de l\'approbation du professeur');
    }
  };

  const rejectTeacher = async (teacherId, reason) => {
    try {
      await axios.post(`${API}/admin/reject-teacher/${teacherId}`, { reason });
      await fetchAdminData(); // Refresh data
      setShowRejectionModal(false);
      setSelectedTeacher(null);
      setRejectionReason('');
    } catch (error) {
      console.error('Error rejecting teacher:', error);
      alert('Erreur lors du rejet du professeur');
    }
  };

  const handleApprovalClick = (teacher) => {
    setSelectedTeacher(teacher);
    setShowApprovalModal(true);
  };

  const handleRejectionClick = (teacher) => {
    setSelectedTeacher(teacher);
    setShowRejectionModal(true);
  };

  const deleteCourse = async (courseId, courseTitle) => {
    if (window.confirm(`Êtes-vous sûr de vouloir supprimer le cours "${courseTitle}" ? Cette action supprimera aussi tous les chapitres et données associées.`)) {
      try {
        await axios.delete(`${API}/admin/courses/${courseId}`);
        setCourses(courses.filter(c => c.id !== courseId));
        await fetchAdminData(); // Refresh stats
      } catch (error) {
        console.error('Error deleting course:', error);
        alert('Erreur lors de la suppression du cours');
      }
    }
  };

  const viewCourse = async (course) => {
    try {
      // Use admin-specific endpoint for complete course details
      const response = await axios.get(`${API}/admin/courses/${course.id}/complete-details`);
      setCourseToView({
        ...course,
        details: response.data
      });
      setShowCourseViewModal(true);
    } catch (error) {
      console.error('Error fetching course details:', error);
      // Fallback to basic course info if detailed endpoint doesn't exist
      setCourseToView(course);
      setShowCourseViewModal(true);
    }
  };

  // Freemium payment management functions
  const handlePaymentAction = (payment, action) => {
    setSelectedPayment(payment);
    setPaymentAction(action);
    setAdminNotes('');
    setShowPaymentModal(true);
  };

  const submitPaymentAction = async () => {
    if (!selectedPayment) return;

    try {
      const endpoint = paymentAction === 'approve' 
        ? `${API}/admin/purchases/${selectedPayment.id}/approve`
        : `${API}/admin/purchases/${selectedPayment.id}/reject`;

      const data = paymentAction === 'approve' 
        ? { admin_notes: adminNotes }
        : { admin_notes: adminNotes || 'Paiement rejeté par l\'administrateur' };

      await axios.put(endpoint, data);

      // Actualiser les données
      await fetchAdminData();
      
      // Fermer la modale
      setShowPaymentModal(false);
      setSelectedPayment(null);
      setAdminNotes('');

      alert(`Paiement ${paymentAction === 'approve' ? 'approuvé' : 'rejeté'} avec succès !`);
    } catch (error) {
      console.error(`Error ${paymentAction}ing payment:`, error);
      alert(`Erreur lors de ${paymentAction === 'approve' ? 'l\'approbation' : 'du rejet'} du paiement`);
    }
  };

  const handleUpdateCoursePricing = (course) => {
    setCourseToPrice(course);
    setShowPricingModal(true);
  };

  const submitCoursePricing = async (pricing) => {
    if (!courseToPrice) return;

    try {
      await axios.put(`${API}/admin/courses/${courseToPrice.id}/pricing`, pricing);
      
      // Actualiser les données
      await fetchAdminData();
      
      // Fermer la modale
      setShowPricingModal(false);
      setCourseToPrice(null);

      alert('Prix du cours mis à jour avec succès !');
    } catch (error) {
      console.error('Error updating course pricing:', error);
      alert('Erreur lors de la mise à jour des prix');
    }
  };

  // PDF Support management functions for admin
  const handleAdminDownloadPDF = async (lessonId, displayName) => {
    try {
      const response = await axios.get(`${API}/lessons/${lessonId}/pdf-support/download`, {
        responseType: 'blob'
      });
      
      // Créer un lien de téléchargement
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${displayName}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading PDF:', error);
      alert('Erreur lors du téléchargement du fichier PDF');
    }
  };

  const handleAdminDeletePDF = async (lessonId, displayName) => {
    const confirmDelete = window.confirm(
      `[ADMIN] Êtes-vous sûr de vouloir supprimer le support PDF "${displayName}" ?\n\n` +
      `Cette action est irréversible et supprimera définitivement le fichier.`
    );
    
    if (!confirmDelete) return;

    try {
      await axios.delete(`${API}/lessons/${lessonId}/pdf-support`);
      alert('Support PDF supprimé avec succès');
      
      // Actualiser les données admin
      await fetchAdminData();
    } catch (error) {
      console.error('Error deleting PDF:', error);
      alert('Erreur lors de la suppression du support PDF');
    }
  };

  // Filter courses based on search term
  useEffect(() => {
    if (!courseSearchTerm) {
      setFilteredCourses(courses);
    } else {
      const filtered = courses.filter(course => 
        course.title.toLowerCase().includes(courseSearchTerm.toLowerCase()) ||
        course.teacher_name.toLowerCase().includes(courseSearchTerm.toLowerCase())
      );
      setFilteredCourses(filtered);
    }
  }, [courses, courseSearchTerm]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header Admin */}
      <div className="bg-gradient-to-r from-purple-600 to-blue-600 text-white p-6">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">🛡️ Tableau de Bord Administrateur</h1>
            <p className="mt-2 opacity-90">Bienvenue, {user.name}</p>
          </div>
          <button
            onClick={logout}
            className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg transition-all duration-200 flex items-center space-x-2 backdrop-blur-sm"
          >
            <span>🚪</span>
            <span>Déconnexion</span>
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* Navigation des onglets */}
        <div className="mb-8 border-b border-gray-200">
          <nav className="-mb-px flex space-x-8">
            {[
              { id: 'dashboard', name: 'Tableau de bord', icon: '📊' },
              { 
                id: 'pending', 
                name: 'Inscriptions à valider', 
                icon: '⏳', 
                count: pendingTeachers.length 
              },
              { 
                id: 'payments', 
                name: 'Paiements', 
                icon: '💳', 
                count: pendingPayments.length 
              },
              { 
                id: 'evaluations', 
                name: 'Évaluations Finales', 
                icon: '🎯', 
                count: finalEvaluations.length 
              },
              { 
                id: 'pdf-supports', 
                name: 'Supports PDF', 
                icon: '📄', 
                count: allPDFSupports.length 
              },
              { id: 'users', name: 'Utilisateurs', icon: '👥' },
              { id: 'courses', name: 'Cours', icon: '📚' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 px-4 border-b-2 font-medium text-sm relative ${
                  activeTab === tab.id
                    ? 'border-purple-500 text-purple-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {tab.icon} {tab.name}
                {tab.count > 0 && (
                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* Contenu des onglets */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-gray-900">Statistiques de la plateforme</h2>
            
            {/* Cartes de statistiques */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-blue-100 text-blue-600">
                    <span className="text-2xl">👥</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Total Utilisateurs</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.users?.total || 0}</p>
                    <p className="text-sm text-green-600">+{stats?.users?.recent || 0} cette semaine</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-green-100 text-green-600">
                    <span className="text-2xl">🎓</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Étudiants</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.users?.students || 0}</p>
                    <p className="text-sm text-gray-500">{((stats?.users?.students / stats?.users?.total) * 100).toFixed(1)}% du total</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-purple-100 text-purple-600">
                    <span className="text-2xl">👨‍🏫</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Professeurs</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.users?.teachers || 0}</p>
                    <p className="text-sm text-gray-500">{((stats?.users?.teachers / stats?.users?.total) * 100).toFixed(1)}% du total</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-orange-100 text-orange-600">
                    <span className="text-2xl">📚</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Cours Totaux</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.courses?.total || 0}</p>
                    <p className="text-sm text-green-600">+{stats?.courses?.recent || 0} cette semaine</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-red-100 text-red-600">
                    <span className="text-2xl">🎥</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Chapitres</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.lessons?.total || 0}</p>
                    <p className="text-sm text-gray-500">Dans tous les cours</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-teal-100 text-teal-600">
                    <span className="text-2xl">📝</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Inscriptions</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.enrollments?.total || 0}</p>
                    <p className="text-sm text-green-600">+{stats?.enrollments?.recent || 0} cette semaine</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-yellow-100 text-yellow-600">
                    <span className="text-2xl">🏆</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Quiz Tentatives</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.quiz_attempts?.total || 0}</p>
                    <p className="text-sm text-gray-500">Toutes tentatives</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-indigo-100 text-indigo-600">
                    <span className="text-2xl">🛡️</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Administrateurs</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.users?.admins || 0}</p>
                    <p className="text-sm text-gray-500">Comptes admin</p>
                  </div>
                </div>
              </div>

              {/* Nouvelle carte pour les professeurs en attente */}
              <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-orange-500">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-orange-100 text-orange-600">
                    <span className="text-2xl">⏳</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Professeurs en attente</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.teachers?.pending || 0}</p>
                    <p className="text-sm text-orange-600">Validation requise</p>
                  </div>
                </div>
              </div>

              {/* Carte des statistiques des professeurs */}
              <div className="bg-white p-6 rounded-lg shadow-md">
                <div className="flex items-center">
                  <div className="p-3 rounded-full bg-blue-100 text-blue-600">
                    <span className="text-2xl">✅</span>
                  </div>
                  <div className="ml-4">
                    <p className="text-sm font-medium text-gray-600">Professeurs actifs</p>
                    <p className="text-2xl font-semibold text-gray-900">{stats?.teachers?.active || 0}</p>
                    <p className="text-sm text-green-600">Comptes validés</p>
                  </div>
                </div>
              </div>

              {stats?.teachers?.rejected > 0 && (
                <div className="bg-white p-6 rounded-lg shadow-md">
                  <div className="flex items-center">
                    <div className="p-3 rounded-full bg-red-100 text-red-600">
                      <span className="text-2xl">❌</span>
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-medium text-gray-600">Professeurs rejetés</p>
                      <p className="text-2xl font-semibold text-gray-900">{stats?.teachers?.rejected || 0}</p>
                      <p className="text-sm text-red-600">Candidatures refusées</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Cartes des statistiques d'évaluation finale */}
              {evaluationStatistics && (
                <>
                  <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-purple-500">
                    <div className="flex items-center">
                      <div className="p-3 rounded-full bg-purple-100 text-purple-600">
                        <span className="text-2xl">🧠</span>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-medium text-gray-600">QCM Évaluations</p>
                        <p className="text-2xl font-semibold text-gray-900">{evaluationStatistics.qcm_statistics?.total_evaluations || 0}</p>
                        <p className="text-sm text-purple-600">
                          {evaluationStatistics.qcm_statistics?.completed_attempts || 0} tentatives complètes
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-green-500">
                    <div className="flex items-center">
                      <div className="p-3 rounded-full bg-green-100 text-green-600">
                        <span className="text-2xl">📋</span>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-medium text-gray-600">Exercices Pratiques</p>
                        <p className="text-2xl font-semibold text-gray-900">{evaluationStatistics.practical_statistics?.total_exercises || 0}</p>
                        <p className="text-sm text-green-600">
                          {evaluationStatistics.practical_statistics?.total_submissions || 0} soumissions
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-blue-500">
                    <div className="flex items-center">
                      <div className="p-3 rounded-full bg-blue-100 text-blue-600">
                        <span className="text-2xl">🎯</span>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-medium text-gray-600">Cours Validés</p>
                        <p className="text-2xl font-semibold text-gray-900">{evaluationStatistics.final_evaluation_statistics?.completed_courses || 0}</p>
                        <p className="text-sm text-blue-600">
                          {evaluationStatistics.final_evaluation_statistics?.completion_rate?.toFixed(1) || 0}% de réussite
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-indigo-500">
                    <div className="flex items-center">
                      <div className="p-3 rounded-full bg-indigo-100 text-indigo-600">
                        <span className="text-2xl">📊</span>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-medium text-gray-600">Score Moyen QCM</p>
                        <p className="text-2xl font-semibold text-gray-900">{evaluationStatistics.qcm_statistics?.average_score || 0}/20</p>
                        <p className="text-sm text-indigo-600">
                          {evaluationStatistics.qcm_statistics?.success_rate?.toFixed(1) || 0}% de réussite
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-teal-500">
                    <div className="flex items-center">
                      <div className="p-3 rounded-full bg-teal-100 text-teal-600">
                        <span className="text-2xl">📈</span>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-medium text-gray-600">Score Moyen Exercices</p>
                        <p className="text-2xl font-semibold text-gray-900">{evaluationStatistics.practical_statistics?.average_score || 0}/20</p>
                        <p className="text-sm text-teal-600">
                          {evaluationStatistics.practical_statistics?.success_rate?.toFixed(1) || 0}% de réussite
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Nouvel onglet Inscriptions à valider */}
        {activeTab === 'pending' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-900">Inscriptions à valider</h2>
              <div className="flex items-center space-x-2">
                <span className="text-sm text-gray-500">
                  {pendingTeachers.length} professeur{pendingTeachers.length !== 1 ? 's' : ''} en attente
                </span>
                <button
                  onClick={() => fetchAdminData()}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition duration-200"
                >
                  🔄 Actualiser
                </button>
              </div>
            </div>

            {pendingTeachers.length === 0 ? (
              <div className="bg-white p-12 rounded-lg shadow-md text-center">
                <div className="text-6xl mb-4">✅</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune inscription en attente</h3>
                <p className="text-gray-500">Toutes les demandes d'inscription professeur ont été traitées.</p>
              </div>
            ) : (
              <div className="bg-white shadow-md rounded-lg overflow-hidden">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Professeur</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date d'inscription</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Statut</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {pendingTeachers.map((teacher) => (
                      <tr key={teacher.id}>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-gray-200">
                              {teacher.profile_picture ? (
                                <img 
                                  src={teacher.profile_picture} 
                                  alt="Photo de profil" 
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
                                  {teacher.first_name ? teacher.first_name.charAt(0).toUpperCase() : teacher.name?.charAt(0).toUpperCase() || '👨‍🏫'}
                                </div>
                              )}
                            </div>
                            <div className="ml-4">
                              <div className="text-sm font-medium text-gray-900">
                                {teacher.first_name ? `${teacher.first_name} ${teacher.name}` : teacher.name}
                              </div>
                              <div className="text-sm text-gray-500">👨‍🏫 Professeur</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{teacher.email}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(teacher.created_at).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">
                            ⏳ En attente
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <div className="flex space-x-2">
                            <button
                              onClick={() => handleApprovalClick(teacher)}
                              className="bg-green-600 text-white px-3 py-1 rounded-lg hover:bg-green-700 transition duration-200 text-sm"
                            >
                              ✅ Valider
                            </button>
                            <button
                              onClick={() => handleRejectionClick(teacher)}
                              className="bg-red-600 text-white px-3 py-1 rounded-lg hover:bg-red-700 transition duration-200 text-sm"
                            >
                              ❌ Refuser
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'evaluations' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-900">🎯 Évaluations Finales</h2>
              <div className="flex items-center space-x-3">
                <div className="text-sm text-gray-600">
                  {finalEvaluations.length} évaluations totales
                </div>
              </div>
            </div>

            {/* Statistiques détaillées d'évaluation */}
            {evaluationStatistics && (
              <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200 rounded-xl p-6">
                <h3 className="text-lg font-semibold text-indigo-900 mb-4">📊 Statistiques Globales des Évaluations</h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white/70 backdrop-blur-sm rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-purple-700">QCM Créés</span>
                      <span className="text-purple-600">🧠</span>
                    </div>
                    <div className="text-2xl font-bold text-purple-900">
                      {evaluationStatistics.qcm_statistics?.total_evaluations || 0}
                    </div>
                    <div className="text-xs text-purple-600">
                      {evaluationStatistics.qcm_statistics?.completed_attempts || 0} tentatives
                    </div>
                  </div>

                  <div className="bg-white/70 backdrop-blur-sm rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-green-700">Exercices Créés</span>
                      <span className="text-green-600">📋</span>
                    </div>
                    <div className="text-2xl font-bold text-green-900">
                      {evaluationStatistics.practical_statistics?.total_exercises || 0}
                    </div>
                    <div className="text-xs text-green-600">
                      {evaluationStatistics.practical_statistics?.total_submissions || 0} soumissions
                    </div>
                  </div>

                  <div className="bg-white/70 backdrop-blur-sm rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-blue-700">Taux Réussite QCM</span>
                      <span className="text-blue-600">📈</span>
                    </div>
                    <div className="text-2xl font-bold text-blue-900">
                      {evaluationStatistics.qcm_statistics?.success_rate?.toFixed(1) || 0}%
                    </div>
                    <div className="text-xs text-blue-600">
                      Score: {evaluationStatistics.qcm_statistics?.average_score || 0}/20
                    </div>
                  </div>

                  <div className="bg-white/70 backdrop-blur-sm rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-teal-700">Cours Validés</span>
                      <span className="text-teal-600">🎓</span>
                    </div>
                    <div className="text-2xl font-bold text-teal-900">
                      {evaluationStatistics.final_evaluation_statistics?.completed_courses || 0}
                    </div>
                    <div className="text-xs text-teal-600">
                      {evaluationStatistics.final_evaluation_statistics?.completion_rate?.toFixed(1) || 0}% de réussite
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Liste des évaluations finales */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200">
              <div className="px-6 py-4 border-b border-gray-200">
                <h3 className="text-lg font-semibold text-gray-900">📋 Vue d'Ensemble des Évaluations</h3>
                <p className="text-sm text-gray-600 mt-1">
                  Gestion et monitoring de toutes les évaluations finales de la plateforme
                </p>
              </div>

              {loadingEvaluations ? (
                <div className="p-8 text-center">
                  <div className="text-4xl mb-4">⏳</div>
                  <p className="text-gray-600">Chargement des évaluations...</p>
                </div>
              ) : finalEvaluations.length === 0 ? (
                <div className="p-8 text-center">
                  <div className="text-6xl mb-4">📊</div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune évaluation disponible</h3>
                  <p className="text-gray-600">
                    Aucune évaluation finale n'a encore été commencée par les étudiants.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Étudiant
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Cours
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Professeur
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          QCM
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Exercice
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Moyenne
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Statut
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Dernière MAJ
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {finalEvaluations.map((evaluation, index) => (
                        <tr key={evaluation.student_id + evaluation.course_id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-10 h-10 bg-gradient-to-r from-blue-400 to-purple-500 rounded-full flex items-center justify-center text-white font-semibold">
                                {evaluation.student_name?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <div className="ml-4">
                                <div className="text-sm font-medium text-gray-900">
                                  {evaluation.student_name || 'Nom inconnu'}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {evaluation.student_email || 'Email inconnu'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-gray-900">
                              {evaluation.course_title || 'Cours inconnu'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {evaluation.teacher_name || 'Professeur inconnu'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              {evaluation.qcm_score !== null ? (
                                <>
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                    evaluation.qcm_passed 
                                      ? 'bg-green-100 text-green-800' 
                                      : 'bg-red-100 text-red-800'
                                  }`}>
                                    {evaluation.qcm_score}/20
                                  </span>
                                  <span className="text-xs">
                                    {evaluation.qcm_passed ? '✅' : '❌'}
                                  </span>
                                </>
                              ) : evaluation.qcm_completed ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                                  ⏳ En attente
                                </span>
                              ) : (
                                <span className="text-xs text-gray-400">Pas commencé</span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              {evaluation.exercise_score !== null ? (
                                <>
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                    evaluation.exercise_passed 
                                      ? 'bg-green-100 text-green-800' 
                                      : 'bg-red-100 text-red-800'
                                  }`}>
                                    {evaluation.exercise_score}/20
                                  </span>
                                  <span className="text-xs">
                                    {evaluation.exercise_passed ? '✅' : '❌'}
                                  </span>
                                </>
                              ) : evaluation.exercise_submitted ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                                  ⏳ À corriger
                                </span>
                              ) : (
                                <span className="text-xs text-gray-400">Pas soumis</span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {evaluation.final_average !== null ? (
                              <div className="flex items-center space-x-2">
                                <span className={`text-lg font-bold ${
                                  evaluation.final_average >= 10 ? 'text-green-600' : 'text-red-600'
                                }`}>
                                  {evaluation.final_average}/20
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">-</span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {evaluation.course_validated ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                                🎓 Validé
                              </span>
                            ) : evaluation.final_average !== null ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                ❌ Non validé
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                📚 En cours
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            {new Date(evaluation.updated_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-900">Gestion des Paiements</h2>
              <div className="flex items-center space-x-3">
                <div className="text-sm text-gray-600">
                  {pendingPayments.length} paiement{pendingPayments.length !== 1 ? 's' : ''} en attente
                </div>
                <button
                  onClick={fetchAdminData}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2"
                >
                  <span>🔄</span>
                  <span>Actualiser</span>
                </button>
              </div>
            </div>

            {pendingPayments.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow-sm">
                <div className="text-6xl mb-4">💳</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun paiement en attente</h3>
                <p className="text-gray-600">Tous les paiements ont été traités</p>
              </div>
            ) : (
              <div className="bg-white shadow-sm rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Étudiant
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Formation/Chapitre
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Montant
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Méthode
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Date
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {pendingPayments.map((payment) => (
                        <tr key={payment.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-10 h-10 bg-gradient-to-r from-blue-400 to-purple-600 rounded-full flex items-center justify-center text-white text-sm font-bold">
                                {payment.student_name ? payment.student_name.charAt(0).toUpperCase() : '👤'}
                              </div>
                              <div className="ml-4">
                                <div className="text-sm font-medium text-gray-900">
                                  {payment.student_name || 'Utilisateur inconnu'}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {payment.student_email || 'Email non disponible'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm font-medium text-gray-900">
                              {payment.course_title || 'Cours inconnu'}
                            </div>
                            {payment.chapter_title && (
                              <div className="text-sm text-gray-500">
                                📖 {payment.chapter_title}
                              </div>
                            )}
                            <div className="text-xs text-blue-600 mt-1">
                              {payment.purchase_type === 'full_course' ? '📚 Formation complète' : '📖 Chapitre individuel'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-bold text-green-600">
                              ${payment.amount}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {payment.payment_transaction?.payment_method === 'orange_money' && '📱 Orange Money'}
                              {payment.payment_transaction?.payment_method === 'mpesa' && '💸 M-Pesa'}
                              {payment.payment_transaction?.payment_method === 'cash' && '💵 Espèces'}
                              {payment.payment_transaction?.payment_method === 'other_mobile' && '📲 Autre Mobile'}
                            </div>
                            {payment.payment_transaction?.phone_number && (
                              <div className="text-xs text-gray-500">
                                {payment.payment_transaction.phone_number}
                              </div>
                            )}
                            {payment.payment_transaction?.transaction_reference && (
                              <div className="text-xs text-blue-600">
                                Réf: {payment.payment_transaction.transaction_reference}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {new Date(payment.created_at).toLocaleDateString('fr-FR')}
                            </div>
                            <div className="text-xs text-gray-500">
                              {new Date(payment.created_at).toLocaleTimeString('fr-FR')}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
                            <button
                              onClick={() => handlePaymentAction(payment, 'approve')}
                              className="bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-xs transition duration-200"
                            >
                              ✅ Approuver
                            </button>
                            <button
                              onClick={() => handlePaymentAction(payment, 'reject')}
                              className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-xs transition duration-200"
                            >
                              ❌ Rejeter
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'pdf-supports' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-900">Gestion des Supports PDF</h2>
              <div className="flex items-center space-x-3">
                <div className="text-sm text-gray-600">
                  {allPDFSupports.length} support{allPDFSupports.length !== 1 ? 's' : ''} PDF
                </div>
                <button
                  onClick={fetchAdminData}
                  className="bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2"
                >
                  <span>🔄</span>
                  <span>Actualiser</span>
                </button>
              </div>
            </div>

            {allPDFSupports.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow-sm">
                <div className="text-6xl mb-4">📄</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun support PDF</h3>
                <p className="text-gray-600">Aucun professeur n'a encore ajouté de supports PDF</p>
              </div>
            ) : (
              <div className="bg-white shadow-sm rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Support PDF
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Formation/Chapitre/Leçon
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Professeur
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Taille
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Date
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {allPDFSupports.map((pdf) => (
                        <tr key={pdf.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
                                <span className="text-orange-600 text-lg">📄</span>
                              </div>
                              <div className="ml-4">
                                <div className="text-sm font-medium text-gray-900">
                                  {pdf.display_name}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {pdf.original_filename}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm">
                              <div className="font-medium text-gray-900">
                                📚 {pdf.course_title || 'Formation inconnue'}
                              </div>
                              {pdf.chapter_title && (
                                <div className="text-gray-600">
                                  📖 {pdf.chapter_title}
                                </div>
                              )}
                              <div className="text-blue-600">
                                📝 {pdf.lesson_title || 'Leçon inconnue'}
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-8 h-8 bg-gradient-to-r from-purple-400 to-pink-600 rounded-full flex items-center justify-center text-white text-sm font-bold">
                                {pdf.teacher_name ? pdf.teacher_name.charAt(0).toUpperCase() : '👤'}
                              </div>
                              <div className="ml-3">
                                <div className="text-sm font-medium text-gray-900">
                                  {pdf.teacher_name || 'Professeur inconnu'}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {pdf.teacher_email || 'Email non disponible'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {pdf.file_size ? `${Math.round(pdf.file_size / 1024)} KB` : 'N/A'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {new Date(pdf.upload_date).toLocaleDateString('fr-FR')}
                            </div>
                            <div className="text-xs text-gray-500">
                              {new Date(pdf.upload_date).toLocaleTimeString('fr-FR')}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
                            <button
                              onClick={() => handleAdminDownloadPDF(pdf.lesson_id, pdf.display_name)}
                              className="bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-xs transition duration-200"
                            >
                              ⬇️ Télécharger
                            </button>
                            <button
                              onClick={() => handleAdminDeletePDF(pdf.lesson_id, pdf.display_name)}
                              className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-xs transition duration-200"
                            >
                              🗑️ Supprimer
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-900">Gestion des Utilisateurs</h2>
              <button
                onClick={() => setShowCreateUserModal(true)}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition duration-200"
              >
                ➕ Créer un utilisateur
              </button>
            </div>

            {/* Barre de recherche moderne */}
            <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Rechercher des utilisateurs</h3>
                <div className="flex items-center space-x-2 text-sm text-gray-500">
                  <span>Total: {users.length}</span>
                  <span>•</span>
                  <span>Affichés: {filteredUsers.length}</span>
                </div>
              </div>
              
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-12 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition duration-200"
                  placeholder="Rechercher par nom, prénom, email ou rôle..."
                />
                {searchTerm && (
                  <button
                    onClick={clearSearch}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center"
                  >
                    <svg className="h-5 w-5 text-gray-400 hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
              
              {/* Filtres rapides */}
              <div className="flex flex-wrap gap-2 mt-4">
                <button
                  onClick={() => setSearchTerm('')}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition duration-200 ${
                    searchTerm === '' 
                      ? 'bg-blue-100 text-blue-800' 
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Tous ({users.length})
                </button>
                <button
                  onClick={() => setSearchTerm('admin')}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition duration-200 ${
                    searchTerm === 'admin' 
                      ? 'bg-red-100 text-red-800' 
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  🛡️ Admins ({users.filter(u => u.role === 'admin').length})
                </button>
                <button
                  onClick={() => setSearchTerm('teacher')}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition duration-200 ${
                    searchTerm === 'teacher' 
                      ? 'bg-purple-100 text-purple-800' 
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  👨‍🏫 Professeurs ({users.filter(u => u.role === 'teacher').length})
                </button>
                <button
                  onClick={() => setSearchTerm('student')}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition duration-200 ${
                    searchTerm === 'student' 
                      ? 'bg-blue-100 text-blue-800' 
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  🎓 Étudiants ({users.filter(u => u.role === 'student').length})
                </button>
              </div>
            </div>

            {/* Tableau des utilisateurs */}
            <div className="bg-white shadow-md rounded-lg overflow-hidden">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Utilisateur</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Rôle</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date création</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="px-6 py-12 text-center">
                        <div className="text-gray-500">
                          <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                          <h3 className="mt-2 text-sm font-medium text-gray-900">Aucun utilisateur trouvé</h3>
                          <p className="mt-1 text-sm text-gray-500">
                            {searchTerm ? `Aucun résultat pour "${searchTerm}"` : 'Aucun utilisateur disponible'}
                          </p>
                          {searchTerm && (
                            <button
                              onClick={clearSearch}
                              className="mt-3 text-blue-600 hover:text-blue-800 text-sm font-medium"
                            >
                              Effacer la recherche
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr key={user.id}>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-gray-200">
                              {user.profile_picture ? (
                                <img 
                                  src={user.profile_picture} 
                                  alt="Photo de profil" 
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
                                  {user.first_name ? user.first_name.charAt(0).toUpperCase() : user.name?.charAt(0).toUpperCase() || '?'}
                                </div>
                              )}
                            </div>
                            <div className="ml-4">
                              <div className="text-sm font-medium text-gray-900">
                                {user.first_name ? `${user.first_name} ${user.name}` : user.name}
                              </div>
                              <div className="text-sm text-gray-500">
                                {user.role === 'admin' ? '🛡️ Administrateur' : user.role === 'teacher' ? '👨‍🏫 Professeur' : '🎓 Étudiant'}
                              </div>
                            </div>
                          </div>
                        </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{user.email}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                          user.role === 'admin' ? 'bg-purple-100 text-purple-800' :
                          user.role === 'teacher' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'
                        }`}>
                          {user.role === 'admin' ? 'Administrateur' : user.role === 'teacher' ? 'Professeur' : 'Étudiant'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {user.created_at ? new Date(user.created_at).toLocaleDateString('fr-FR') : 'N/A'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                        <div className="flex space-x-2">
                          <button
                            onClick={() => editUser(user)}
                            className="text-blue-600 hover:text-blue-900"
                          >
                            ✏️ Modifier
                          </button>
                          {user.email !== 'contact.perfecttec@gmail.com' && ( // Don't show delete for main admin
                            <button
                              onClick={() => deleteUser(user.id, user.name)}
                              className="text-red-600 hover:text-red-900"
                            >
                              🗑️ Supprimer
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'courses' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-gray-900">Gestion des Cours</h2>
            
            {/* Search and filter bar */}
            <div className="bg-white shadow-sm rounded-lg p-4">
              <div className="flex items-center space-x-4">
                <div className="flex-1">
                  <input
                    type="text"
                    placeholder="Rechercher par nom de formation ou professeur..."
                    value={courseSearchTerm}
                    onChange={(e) => setCourseSearchTerm(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                <div className="text-sm text-gray-500">
                  {filteredCourses.length} formation(s) trouvée(s)
                </div>
              </div>
            </div>
            
            <div className="bg-white shadow-md rounded-lg overflow-hidden">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Cours</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Professeur</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date création</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredCourses.map((course) => (
                    <tr key={course.id}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div>
                          <div className="text-sm font-medium text-gray-900">{course.title}</div>
                          <div className="text-sm text-gray-500">{course.description?.substring(0, 100)}...</div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{course.teacher_name}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {course.created_at ? new Date(course.created_at).toLocaleDateString('fr-FR') : 'N/A'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                        <div className="flex space-x-2">
                          <button
                            onClick={() => viewCourse(course)}
                            className="bg-blue-100 hover:bg-blue-200 text-blue-700 px-3 py-1 rounded-lg transition duration-200 text-xs"
                            title="Voir les détails du cours"
                          >
                            👁️ Voir
                          </button>
                          <button
                            onClick={() => handleUpdateCoursePricing(course)}
                            className="bg-green-100 hover:bg-green-200 text-green-700 px-3 py-1 rounded-lg transition duration-200 text-xs"
                            title="Modifier les prix"
                          >
                            💰 Prix
                          </button>
                          <button
                            onClick={() => deleteCourse(course.id, course.title)}
                            className="bg-red-100 hover:bg-red-200 text-red-700 px-3 py-1 rounded-lg transition duration-200 text-xs"
                            title="Supprimer le cours"
                          >
                            🗑️ Supprimer
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              
              {filteredCourses.length === 0 && (
                <div className="text-center py-8 text-gray-500">
                  {courseSearchTerm ? 'Aucune formation trouvée pour cette recherche.' : 'Aucune formation disponible.'}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal de création d'utilisateur */}
      {showCreateUserModal && (
        <CreateUserByAdminModal 
          onClose={() => setShowCreateUserModal(false)} 
          onUserCreated={() => {
            setShowCreateUserModal(false);
            fetchAdminData();
          }}
        />
      )}

      {/* Modal d'édition d'utilisateur */}
      {showEditUserModal && userToEdit && (
        <EditUserByAdminModal 
          user={userToEdit}
          onClose={() => {
            setShowEditUserModal(false);
            setUserToEdit(null);
          }} 
          onUserUpdated={() => {
            setShowEditUserModal(false);
            setUserToEdit(null);
            fetchAdminData();
          }}
        />
      )}

      {/* Modal de confirmation d'approbation */}
      {showApprovalModal && selectedTeacher && (
        <TeacherApprovalModal
          teacher={selectedTeacher}
          onClose={() => {
            setShowApprovalModal(false);
            setSelectedTeacher(null);
          }}
          onApprove={() => approveTeacher(selectedTeacher.id)}
        />
      )}

      {/* Modal de rejet avec motif */}
      {showRejectionModal && selectedTeacher && (
        <TeacherRejectionModal
          teacher={selectedTeacher}
          onClose={() => {
            setShowRejectionModal(false);
            setSelectedTeacher(null);
            setRejectionReason('');
          }}
          onReject={(reason) => rejectTeacher(selectedTeacher.id, reason)}
          reason={rejectionReason}
          setReason={setRejectionReason}
        />
      )}

      {/* Modal de visualisation des cours */}
      {showCourseViewModal && courseToView && (
        <CourseViewModal
          course={courseToView}
          onClose={() => {
            setShowCourseViewModal(false);
            setCourseToView(null);
          }}
        />
      )}

      {/* Modal de validation des paiements */}
      {showPaymentModal && selectedPayment && (
        <AdminPaymentModal
          payment={selectedPayment}
          action={paymentAction}
          onClose={() => {
            setShowPaymentModal(false);
            setSelectedPayment(null);
            setPaymentAction('');
            setAdminNotes('');
          }}
          onSubmit={submitPaymentAction}
        />
      )}

      {/* Modal de configuration des prix */}
      {showPricingModal && courseToPrice && (
        <AdminCoursePricingModal
          course={courseToPrice}
          onClose={() => {
            setShowPricingModal(false);
            setCourseToPrice(null);
          }}
          onSubmit={submitCoursePricing}
        />
      )}
    </div>
  );
};

// Modal de confirmation d'approbation de professeur
const TeacherApprovalModal = ({ teacher, onClose, onApprove }) => {
  const [loading, setLoading] = useState(false);

  const handleApprove = async () => {
    setLoading(true);
    try {
      await onApprove();
    } catch (error) {
      console.error('Error approving teacher:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Valider l'inscription professeur</h2>
        
        <div className="mb-6">
          <div className="flex items-center mb-4">
            <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-gray-200">
              {teacher.profile_picture ? (
                <img 
                  src={teacher.profile_picture} 
                  alt="Photo de profil" 
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
                  {teacher.first_name ? teacher.first_name.charAt(0).toUpperCase() : teacher.name?.charAt(0).toUpperCase() || '👨‍🏫'}
                </div>
              )}
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-semibold text-gray-900">
                {teacher.first_name ? `${teacher.first_name} ${teacher.name}` : teacher.name}
              </h3>
              <p className="text-sm text-gray-500">{teacher.email}</p>
            </div>
          </div>
          
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-sm text-green-800">
              <strong>✅ Validation de l'inscription</strong>
            </p>
            <p className="text-sm text-green-700 mt-2">
              En validant cette inscription, le professeur pourra :
            </p>
            <ul className="text-sm text-green-700 mt-2 space-y-1">
              <li>• Se connecter à son espace professeur</li>
              <li>• Créer et gérer ses cours</li>
              <li>• Télécharger des contenus pédagogiques</li>
              <li>• Suivre ses étudiants</li>
            </ul>
          </div>
        </div>

        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
            disabled={loading}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleApprove}
            className="flex-1 bg-green-600 text-white py-2 px-4 rounded-lg hover:bg-green-700 transition duration-200"
            disabled={loading}
          >
            {loading ? 'Validation...' : '✅ Valider'}
          </button>
        </div>
      </div>
    </div>
  );
};

// Modal de rejet de professeur avec motif
const TeacherRejectionModal = ({ teacher, onClose, onReject, reason, setReason }) => {
  const [loading, setLoading] = useState(false);

  const handleReject = async () => {
    setLoading(true);
    try {
      await onReject(reason);
    } catch (error) {
      console.error('Error rejecting teacher:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Refuser l'inscription professeur</h2>
        
        <div className="mb-6">
          <div className="flex items-center mb-4">
            <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-gray-200">
              {teacher.profile_picture ? (
                <img 
                  src={teacher.profile_picture} 
                  alt="Photo de profil" 
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
                  {teacher.first_name ? teacher.first_name.charAt(0).toUpperCase() : teacher.name?.charAt(0).toUpperCase() || '👨‍🏫'}
                </div>
              )}
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-semibold text-gray-900">
                {teacher.first_name ? `${teacher.first_name} ${teacher.name}` : teacher.name}
              </h3>
              <p className="text-sm text-gray-500">{teacher.email}</p>
            </div>
          </div>
          
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
            <p className="text-sm text-red-800">
              <strong>❌ Refus de l'inscription</strong>
            </p>
            <p className="text-sm text-red-700 mt-2">
              Le professeur sera informé par email et ne pourra pas accéder à l'espace professeur.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Motif du refus (optionnel)
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
              rows="3"
              placeholder="Expliquez brièvement pourquoi cette inscription est refusée..."
              disabled={loading}
            />
          </div>
        </div>

        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
            disabled={loading}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleReject}
            className="flex-1 bg-red-600 text-white py-2 px-4 rounded-lg hover:bg-red-700 transition duration-200"
            disabled={loading}
          >
            {loading ? 'Refus...' : '❌ Refuser'}
          </button>
        </div>
      </div>
    </div>
  );
};

// Modal de création d'utilisateur par l'admin
const CreateUserByAdminModal = ({ onClose, onUserCreated }) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'student'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await axios.post(`${API}/admin/create-user`, formData);
      onUserCreated();
    } catch (error) {
      console.error('Error creating user:', error);
      setError(error.response?.data?.detail || 'Erreur lors de la création de l\'utilisateur');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Créer un nouvel utilisateur</h2>
        
        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Nom complet</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({...formData, email: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Mot de passe</label>
            <input
              type="password"
              value={formData.password}
              onChange={(e) => setFormData({...formData, password: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              required
              disabled={loading}
              minLength="6"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Rôle</label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({...formData, role: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              disabled={loading}
            >
              <option value="student">Étudiant</option>
              <option value="teacher">Professeur</option>
              <option value="admin">Administrateur</option>
            </select>
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={loading}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-purple-600 text-white py-2 px-4 rounded-lg hover:bg-purple-700 transition duration-200"
              disabled={loading}
            >
              {loading ? 'Création...' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Modal d'édition d'utilisateur par l'admin
const EditUserByAdminModal = ({ user, onClose, onUserUpdated }) => {
  const [formData, setFormData] = useState({
    name: user.name || '',
    email: user.email || '',
    password: '',
    role: user.role || 'student'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Prepare data - only include password if it's provided
      const updateData = {
        name: formData.name,
        email: formData.email,
        role: formData.role
      };

      // Only include password if it's provided
      if (formData.password.trim()) {
        updateData.password = formData.password;
      }

      await axios.put(`${API}/admin/users/${user.id}`, updateData);
      onUserUpdated();
    } catch (error) {
      console.error('Error updating user:', error);
      setError(error.response?.data?.detail || 'Erreur lors de la modification de l\'utilisateur');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Modifier l'utilisateur</h2>
        
        {error && (
          <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
            {error}
          </div>
        )}
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Nom complet</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({...formData, email: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Nouveau mot de passe (optionnel)
            </label>
            <input
              type="password"
              value={formData.password}
              onChange={(e) => setFormData({...formData, password: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              disabled={loading}
              minLength="6"
              placeholder="Laisser vide pour garder le mot de passe actuel"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Rôle</label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({...formData, role: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              disabled={loading}
            >
              <option value="student">Étudiant</option>
              <option value="teacher">Professeur</option>
              <option value="admin">Administrateur</option>
            </select>
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition duration-200"
              disabled={loading}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-purple-600 text-white py-2 px-4 rounded-lg hover:bg-purple-700 transition duration-200"
              disabled={loading}
            >
              {loading ? 'Modification...' : 'Modifier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Modal de profil utilisateur
const ProfileModal = ({ onClose, onSuccess }) => {
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    name: user?.name || '',
    first_name: user?.first_name || '',
    email: user?.email || '',
    profile_picture: user?.profile_picture || ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [imagePreview, setImagePreview] = useState(user?.profile_picture || '');

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Vérifier le type de fichier
      if (!file.type.startsWith('image/')) {
        setError('Veuillez sélectionner un fichier image valide');
        return;
      }
      
      // Vérifier la taille (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        setError('La taille de l\'image ne doit pas dépasser 5 MB');
        return;
      }
      
      // Convertir en base64
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result;
        setFormData({ ...formData, profile_picture: base64String });
        setImagePreview(base64String);
        setError('');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await axios.put(`${API}/profile`, formData);
      onSuccess();
    } catch (error) {
      console.error('Error updating profile:', error);
      setError(error.response?.data?.detail || 'Erreur lors de la mise à jour du profil');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">👤 Mon Profil</h2>
        
        {error && (
          <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
            {error}
          </div>
        )}
        
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Photo de profil */}
          <div className="text-center">
            <div className="relative inline-block">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-blue-200 shadow-lg mx-auto">
                {imagePreview ? (
                  <img 
                    src={imagePreview} 
                    alt="Photo de profil" 
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white text-2xl font-bold">
                    {formData.name.charAt(0).toUpperCase() || '👤'}
                  </div>
                )}
              </div>
              <label className="absolute bottom-0 right-0 bg-blue-600 text-white p-2 rounded-full cursor-pointer hover:bg-blue-700 transition-colors shadow-lg">
                <input 
                  type="file" 
                  accept="image/*" 
                  onChange={handleImageChange}
                  className="hidden"
                  disabled={loading}
                />
                📷
              </label>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              Cliquez sur l'icône pour changer votre photo
            </p>
          </div>

          {/* Nom */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Nom de famille *
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
              disabled={loading}
              placeholder="Votre nom de famille"
            />
          </div>

          {/* Prénom */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Prénom *
            </label>
            <input
              type="text"
              value={formData.first_name}
              onChange={(e) => setFormData({...formData, first_name: e.target.value})}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
              disabled={loading}
              placeholder="Votre prénom"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Email *
            </label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({...formData, email: e.target.value})}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
              disabled={loading}
              placeholder="votre@email.com"
            />
          </div>

          {/* Rôle (lecture seule) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Rôle
            </label>
            <div className={`w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 ${
              user?.role === 'teacher' 
                ? 'text-purple-800' 
                : user?.role === 'admin' 
                ? 'text-red-800' 
                : 'text-blue-800'
            }`}>
              {user?.role === 'teacher' ? '👨‍🏫 Professeur' : user?.role === 'admin' ? '🛡️ Administrateur' : '👨‍🎓 Étudiant'}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Le rôle ne peut pas être modifié
            </p>
          </div>

          {/* Boutons */}
          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-3 px-4 rounded-lg hover:bg-gray-400 transition duration-200 font-medium"
              disabled={loading}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 px-4 rounded-lg hover:from-blue-700 hover:to-purple-700 transition duration-200 font-medium shadow-lg"
              disabled={loading}
            >
              {loading ? 'Mise à jour...' : 'Sauvegarder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Modal de visualisation des cours pour admin
const CourseViewModal = ({ course, onClose }) => {
  const [courseDetails, setCourseDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [deletingLessonId, setDeletingLessonId] = useState(null);

  useEffect(() => {
    fetchCourseDetails();
  }, [course]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    if (!autoRefreshEnabled) return;
    
    const interval = setInterval(() => {
      refreshCourseDataSilently();
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, [autoRefreshEnabled, course.id]);

  const fetchCourseDetails = async () => {
    try {
      setLoading(true);
      // Use the details from admin endpoint if available
      if (course.details) {
        setCourseDetails({
          ...course,
          chapters: course.details.chapters || [],
          enrolledStudents: course.details.progress || []
        });
      } else {
        // Fallback to individual API calls
        const [chaptersRes, progressRes] = await Promise.all([
          axios.get(`${API}/admin/chapters/${course.id}/lessons`).catch(() => ({ data: [] })),
          axios.get(`${API}/admin/courses/${course.id}/progress`).catch(() => ({ data: [] }))
        ]);
        
        setCourseDetails({
          ...course,
          chapters: chaptersRes.data || [],
          enrolledStudents: progressRes.data || []
        });
      }
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Error fetching course details:', error);
      setCourseDetails({
        ...course,
        chapters: [],
        enrolledStudents: []
      });
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  };

  const refreshCourseDataSilently = async () => {
    try {
      // Re-fetch the course details to get updated enrollment data silently
      const response = await axios.get(`${API}/admin/courses/${course.id}/complete-details`);
      setCourseDetails({
        ...course,
        chapters: response.data.chapters || [],
        enrolledStudents: response.data.progress || []
      });
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Error refreshing course data silently:', error);
    }
  };

  const handleLessonClick = (lesson) => {
    if (lesson.video_filename) {
      setSelectedLesson(lesson);
      setShowVideoModal(true);
    }
  };

  const closeVideoModal = () => {
    setShowVideoModal(false);
    setSelectedLesson(null);
  };

  const refreshCourseData = async () => {
    try {
      setRefreshing(true);
      // Re-fetch the course details to get updated enrollment data
      const response = await axios.get(`${API}/admin/courses/${course.id}/complete-details`);
      setCourseDetails({
        ...course,
        chapters: response.data.chapters || [],
        enrolledStudents: response.data.progress || []
      });
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Error refreshing course data:', error);
    } finally {
      setRefreshing(false);
    }
  };

  const toggleAutoRefresh = () => {
    setAutoRefreshEnabled(!autoRefreshEnabled);
  };

  const handleDeleteLesson = async (lessonId, lessonTitle, chapterId) => {
    const confirmDelete = window.confirm(
      `Êtes-vous sûr de vouloir supprimer la leçon "${lessonTitle}" ?\n\n` +
      `Cette action est irréversible et supprimera :\n` +
      `• La vidéo associée\n` +
      `• Tous les commentaires\n` +
      `• Toutes les tentatives de quiz\n` +
      `• Toute la progression des étudiants\n\n` +
      `Tapez "CONFIRMER" pour continuer.`
    );
    
    if (!confirmDelete) return;
    
    const secondConfirmation = window.prompt(
      `Pour confirmer la suppression de la leçon "${lessonTitle}", veuillez taper "CONFIRMER" :`
    );
    
    if (secondConfirmation !== "CONFIRMER") {
      alert("Suppression annulée. Vous devez taper exactement 'CONFIRMER' pour procéder à la suppression.");
      return;
    }

    try {
      setDeletingLessonId(lessonId);
      await axios.delete(`${API}/lessons/${lessonId}`);
      
      // Actualiser les détails du cours pour refléter la suppression
      await fetchCourseDetails();
      
      alert(`La leçon "${lessonTitle}" a été supprimée avec succès.`);
    } catch (error) {
      console.error('Error deleting lesson:', error);
      alert(
        'Erreur lors de la suppression de la leçon. ' + 
        (error.response?.data?.detail || 'Veuillez réessayer.')
      );
    } finally {
      setDeletingLessonId(null);
    }
  };

  const formatLastUpdated = () => {
    if (!lastUpdated) return '';
    const now = new Date();
    const diffMs = now - lastUpdated;
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    
    if (diffSecs < 60) {
      return `Il y a ${diffSecs}s`;
    } else if (diffMins < 60) {
      return `Il y a ${diffMins}min`;
    } else {
      return lastUpdated.toLocaleTimeString('fr-FR', { 
        hour: '2-digit', 
        minute: '2-digit' 
      });
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-2xl p-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p>Chargement des détails du cours...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 p-6 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{course.title}</h2>
              <p className="text-gray-600">👨‍🏫 Professeur: <span className="font-medium">{course.teacher_name}</span></p>
              <p className="text-sm text-gray-500">Créé le: {course.created_at ? new Date(course.created_at).toLocaleDateString('fr-FR') : 'N/A'}</p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 text-2xl"
              title="Fermer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Course Description */}
          <div className="bg-gray-50 rounded-lg p-4">
            <h3 className="font-semibold text-gray-900 mb-2">📝 Description</h3>
            <p className="text-gray-700">{course.description || 'Aucune description disponible'}</p>
          </div>

          {/* Statistics with Real-time Indicator */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-blue-50 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-blue-600">{courseDetails?.chapters?.length || 0}</div>
              <div className="text-sm text-blue-800">Chapitres</div>
            </div>
            <div className="bg-green-50 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-green-600">
                {courseDetails?.chapters?.reduce((total, chapter) => total + (chapter.lessons?.length || 0), 0) || 0}
              </div>
              <div className="text-sm text-green-800">Leçons totales</div>
            </div>
            <div className="bg-purple-50 rounded-lg p-4 text-center relative">
              <div className="text-2xl font-bold text-purple-600 flex items-center justify-center space-x-2">
                <span>{courseDetails?.enrolledStudents?.length || 0}</span>
                {autoRefreshEnabled && (
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" title="Mise à jour automatique active"></div>
                )}
              </div>
              <div className="text-sm text-purple-800">Étudiants inscrits</div>
              {lastUpdated && (
                <div className="text-xs text-purple-600 mt-1">{formatLastUpdated()}</div>
              )}
            </div>
          </div>

          {/* Chapters and Lessons */}
          <div>
            <h3 className="text-xl font-bold text-gray-900 mb-4">📚 Contenu du cours</h3>
            {courseDetails?.chapters?.length > 0 ? (
              <div className="space-y-4">
                {courseDetails.chapters.map((chapter, chapterIndex) => (
                  <div key={chapter.id} className="border border-gray-200 rounded-lg">
                    <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-gray-900">
                          📖 Chapitre {chapterIndex + 1}: {chapter.title}
                        </h4>
                        <span className="text-sm text-gray-500">
                          {chapter.lessons?.length || 0} leçon(s)
                        </span>
                      </div>
                      {chapter.description && (
                        <p className="text-sm text-gray-600 mt-1">{chapter.description}</p>
                      )}
                    </div>
                    
                    {chapter.lessons?.length > 0 ? (
                      <div className="p-4">
                        <div className="space-y-2">
                          {chapter.lessons.map((lesson, lessonIndex) => (
                            <div 
                              key={lesson.id} 
                              className={`flex items-center space-x-3 p-3 bg-white border border-gray-100 rounded-lg transition-all duration-200 ${
                                lesson.video_filename 
                                  ? 'cursor-pointer hover:bg-blue-50 hover:border-blue-200' 
                                  : ''
                              }`}
                              onClick={() => handleLessonClick(lesson)}
                              title={lesson.video_filename ? "Cliquer pour voir la vidéo" : ""}
                            >
                              <div className="w-8 h-8 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-sm font-medium">
                                {lessonIndex + 1}
                              </div>
                              <div className="flex-1">
                                <div className="flex items-center space-x-2">
                                  <div className="font-medium text-gray-900">{lesson.title}</div>
                                  {lesson.video_filename && (
                                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full">
                                      ▶️ Vidéo disponible
                                    </span>
                                  )}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {lesson.video_filename && '🎥 Vidéo'}
                                  {lesson.type === 'document' && '📄 Document'}
                                  {lesson.quiz && (lesson.video_filename ? ' • ❓ Quiz' : '❓ Quiz')}
                                  {lesson.video_type && ` • ${lesson.video_type}`}
                                  {lesson.video_filename && lesson.video_size && ` • ${Math.round(lesson.video_size / 1024 / 1024)} MB`}
                                </div>
                                {lesson.description && (
                                  <div className="text-sm text-gray-600 mt-1">{lesson.description}</div>
                                )}
                                {lesson.video_filename && (
                                  <div className="text-xs text-blue-600 mt-1">
                                    👆 Cliquer pour voir la vidéo
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center space-x-2">
                                <div className="text-xs text-gray-400">
                                  {lesson.created_at ? new Date(lesson.created_at).toLocaleDateString('fr-FR') : ''}
                                </div>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation(); // Empêcher le clic sur la leçon
                                    handleDeleteLesson(lesson.id, lesson.title, chapter.id);
                                  }}
                                  disabled={deletingLessonId === lesson.id}
                                  className={`${
                                    deletingLessonId === lesson.id
                                      ? 'text-gray-400 cursor-not-allowed'
                                      : 'text-red-500 hover:text-red-700 hover:bg-red-50'
                                  } p-2 rounded-lg transition-all duration-200 flex items-center space-x-1`}
                                  title={
                                    deletingLessonId === lesson.id 
                                      ? "Suppression en cours..." 
                                      : `Supprimer la leçon "${lesson.title}"`
                                  }
                                >
                                  <span className="text-sm">
                                    {deletingLessonId === lesson.id ? '⏳' : '🗑️'}
                                  </span>
                                  <span className="text-xs font-medium">
                                    {deletingLessonId === lesson.id ? 'Suppression...' : 'Supprimer'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 text-center text-gray-500">
                        Aucune leçon dans ce chapitre
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <div className="text-4xl mb-2">📚</div>
                <p>Aucun chapitre trouvé pour cette formation</p>
              </div>
            )}
          </div>

          {/* Enrolled Students */}
          {courseDetails?.enrolledStudents?.length > 0 && (
            <div>
              <h3 className="text-xl font-bold text-gray-900 mb-4">👥 Étudiants inscrits</h3>
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {courseDetails.enrolledStudents.slice(0, 12).map((student, index) => (
                    <div key={index} className="flex items-center space-x-2 text-sm">
                      <div className="w-6 h-6 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-xs">
                        {index + 1}
                      </div>
                      <span className="text-gray-700">{student.student_name || `Étudiant ${index + 1}`}</span>
                    </div>
                  ))}
                </div>
                {courseDetails.enrolledStudents.length > 12 && (
                  <p className="text-sm text-gray-500 mt-2">
                    ... et {courseDetails.enrolledStudents.length - 12} autre(s) étudiant(s)
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer with Enhanced Controls */}
        <div className="sticky bottom-0 bg-gray-50 px-6 py-4 border-t border-gray-200 rounded-b-xl">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-4">
              <div className="text-sm text-gray-500">
                Mode lecture seule - Aucune modification possible
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={refreshCourseData}
                  disabled={refreshing}
                  className={`text-sm px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2 font-medium shadow-sm ${
                    refreshing 
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                      : 'bg-blue-100 hover:bg-blue-200 text-blue-700 hover:shadow-md'
                  }`}
                  title="Actualiser les données d'inscription maintenant"
                >
                  <span className={refreshing ? 'animate-spin' : ''}>{refreshing ? '⏳' : '🔄'}</span>
                  <span>{refreshing ? 'Actualisation...' : 'Actualiser'}</span>
                </button>
                
                <button
                  onClick={toggleAutoRefresh}
                  className={`text-xs px-3 py-2 rounded-lg transition duration-200 flex items-center space-x-2 ${
                    autoRefreshEnabled 
                      ? 'bg-green-100 text-green-700 hover:bg-green-200' 
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                  title={autoRefreshEnabled ? "Désactiver la mise à jour automatique" : "Activer la mise à jour automatique"}
                >
                  <span>{autoRefreshEnabled ? '🟢' : '⚪'}</span>
                  <span>Auto</span>
                </button>
              </div>
              
              {lastUpdated && (
                <div className="text-xs text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
                  Dernière MàJ: {formatLastUpdated()}
                </div>
              )}
            </div>
            <button
              onClick={onClose}
              className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg transition duration-200"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>

      {/* Video Modal */}
      {showVideoModal && selectedLesson && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] overflow-hidden">
            {/* Video Modal Header */}
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 rounded-t-xl">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-gray-900">{selectedLesson.title}</h3>
                  {selectedLesson.description && (
                    <p className="text-sm text-gray-600 mt-1">{selectedLesson.description}</p>
                  )}
                </div>
                <button
                  onClick={closeVideoModal}
                  className="text-gray-400 hover:text-gray-600 text-3xl ml-4 p-1"
                  title="Fermer la vidéo"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Video Content */}
            <div className="p-6 bg-gray-50">
              <div className="relative bg-black rounded-lg overflow-hidden shadow-lg">
                <video
                  controls
                  className="w-full h-auto max-h-[65vh]"
                  preload="metadata"
                  style={{ minHeight: '400px' }}
                  onError={(e) => {
                    console.error('Erreur de lecture vidéo:', e);
                  }}
                >
                  <source 
                    src={`${API}/lessons/${selectedLesson.id}/video?token=${localStorage.getItem('token')}`}
                    type={selectedLesson.video_type || 'video/mp4'} 
                  />
                  Votre navigateur ne supporte pas la lecture vidéo.
                </video>
              </div>
            </div>
            
            {/* Video Metadata Info */}
            <div className="px-6 pb-4 bg-gray-50">
              <div className="grid grid-cols-3 gap-6">
                <div className="text-center p-4 bg-white rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm font-medium text-gray-500 mb-1">Type de fichier</div>
                  <div className="text-lg font-semibold text-gray-900">{selectedLesson.video_type || 'video/mp4'}</div>
                </div>
                <div className="text-center p-4 bg-white rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm font-medium text-gray-500 mb-1">Taille</div>
                  <div className="text-lg font-semibold text-gray-900">
                    {selectedLesson.video_size ? `${Math.round(selectedLesson.video_size / 1024 / 1024)} MB` : 'N/A'}
                  </div>
                </div>
                <div className="text-center p-4 bg-white rounded-lg shadow-sm border border-gray-200">
                  <div className="text-sm font-medium text-gray-500 mb-1">Ajouté le</div>
                  <div className="text-lg font-semibold text-gray-900">
                    {selectedLesson.created_at ? new Date(selectedLesson.created_at).toLocaleDateString('fr-FR') : 'N/A'}
                  </div>
                </div>
              </div>

              {/* Quiz Info if available */}
              {selectedLesson.quiz && (
                <div className="mt-4 p-4 bg-yellow-50 border-l-4 border-yellow-400 rounded-r-lg">
                  <div className="flex items-center">
                    <span className="text-yellow-500 text-xl mr-3">❓</span>
                    <div>
                      <div className="font-semibold text-yellow-800">Cette leçon contient un quiz</div>
                      <p className="text-sm text-yellow-700 mt-1">
                        Les étudiants doivent regarder la vidéo avant de pouvoir accéder au quiz.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Video Modal Footer - Enhanced Button */}
            <div className="bg-white px-6 py-4 border-t border-gray-200 rounded-b-xl">
              <div className="flex justify-between items-center">
                <div className="text-sm text-gray-500 font-medium">
                  Mode administrateur - Visualisation du contenu professeur
                </div>
                <button
                  onClick={closeVideoModal}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-lg font-semibold text-base transition duration-200 shadow-lg hover:shadow-xl transform hover:scale-105"
                >
                  Fermer la vidéo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Purchase Modal Component
const PurchaseModal = ({ course, chapter, purchaseType, pricing, onClose, onSuccess }) => {
  const [paymentMethod, setPaymentMethod] = useState('orange_money');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [transactionReference, setTransactionReference] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const amount = purchaseType === 'full_course' 
    ? pricing?.full_price || 75
    : chapter?.price || pricing?.chapter_price || 15;

  const title = purchaseType === 'full_course'
    ? `Acheter toute la formation "${course.title}"`
    : `Acheter le chapitre "${chapter?.title}"`;

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setProofImage(event.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    // Validation
    if (!phoneNumber.trim()) {
      alert('Veuillez saisir votre numéro de téléphone');
      return;
    }

    if (paymentMethod !== 'cash' && !transactionReference.trim()) {
      alert('Veuillez saisir la référence de transaction');
      return;
    }

    setIsSubmitting(true);

    try {
      const purchaseData = {
        course_id: course.id,
        chapter_id: purchaseType === 'chapter' ? chapter?.id : undefined,
        payment_method: paymentMethod,
        phone_number: phoneNumber,
        transaction_reference: transactionReference,
        proof_image: proofImage,
        notes: notes
      };

      await axios.post(`${API}/courses/${course.id}/purchase`, purchaseData);
      
      alert(`Paiement soumis avec succès !\n\nMontant: $${amount}\nMéthode: ${getPaymentMethodLabel(paymentMethod)}\n\nVotre paiement est en attente de validation par l'administrateur. Vous recevrez un email de confirmation une fois le paiement approuvé.`);
      
      onSuccess();
    } catch (error) {
      console.error('Error submitting payment:', error);
      alert('Erreur lors de la soumission du paiement: ' + (error.response?.data?.detail || 'Veuillez réessayer'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPaymentMethodLabel = (method) => {
    switch (method) {
      case 'orange_money': return 'Orange Money';
      case 'mpesa': return 'M-Pesa';
      case 'cash': return 'Paiement en espèces';
      case 'other_mobile': return 'Autre mobile money';
      default: return method;
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[95vh] overflow-y-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">💳 Processus d'Achat</h2>
              <p className="text-green-100 text-sm mt-1">{title}</p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6">
          {/* Purchase Summary */}
          <div className="bg-gray-50 rounded-lg p-4 mb-6">
            <h3 className="font-semibold text-gray-900 mb-3">📋 Résumé de l'achat</h3>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-gray-600">Formation:</span>
                <span className="font-medium">{course.title}</span>
              </div>
              {purchaseType === 'chapter' && chapter && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Chapitre:</span>
                  <span className="font-medium">{chapter.title}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">Type:</span>
                <span className="font-medium">
                  {purchaseType === 'full_course' ? 'Formation complète' : 'Chapitre individuel'}
                </span>
              </div>
              <div className="flex justify-between text-lg font-bold text-green-600 pt-2 border-t">
                <span>Montant total:</span>
                <span>${amount}</span>
              </div>
            </div>
          </div>

          {/* Payment Method */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-3">
              💳 Méthode de paiement
            </label>
            <div className="grid grid-cols-2 gap-3">
              {[
                { value: 'orange_money', label: 'Orange Money', icon: '📱' },
                { value: 'mpesa', label: 'M-Pesa', icon: '💸' },
                { value: 'cash', label: 'Espèces', icon: '💵' },
                { value: 'other_mobile', label: 'Autre Mobile', icon: '📲' }
              ].map((method) => (
                <button
                  key={method.value}
                  type="button"
                  onClick={() => setPaymentMethod(method.value)}
                  className={`p-3 rounded-lg border-2 transition-all duration-200 flex items-center space-x-2 ${
                    paymentMethod === method.value
                      ? 'border-green-500 bg-green-50 text-green-700'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <span className="text-lg">{method.icon}</span>
                  <span className="font-medium">{method.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Phone Number */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📞 Numéro de téléphone *
            </label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="Ex: +237 123 456 789"
              required
            />
          </div>

          {/* Transaction Reference (not for cash) */}
          {paymentMethod !== 'cash' && (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                🔢 Référence de transaction *
              </label>
              <input
                type="text"
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                placeholder="Ex: TXN123456789"
                required
              />
              <p className="text-xs text-gray-500 mt-1">
                Référence obtenue après le paiement via {getPaymentMethodLabel(paymentMethod)}
              </p>
            </div>
          )}

          {/* Proof Image */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📷 Preuve de paiement (optionnel)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
            />
            {proofImage && (
              <div className="mt-2">
                <img 
                  src={proofImage} 
                  alt="Preuve de paiement" 
                  className="max-w-xs rounded-lg border"
                />
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📝 Notes additionnelles (optionnel)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="Ajoutez des informations supplémentaires..."
            />
          </div>

          {/* Instructions */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <h4 className="font-semibold text-blue-900 mb-2">ℹ️ Instructions</h4>
            <div className="text-sm text-blue-800 space-y-1">
              <p>• Effectuez votre paiement via la méthode choisie</p>
              <p>• Remplissez ce formulaire avec les détails du paiement</p>
              <p>• L'administrateur validera votre paiement manuellement</p>
              <p>• Vous recevrez un email de confirmation une fois approuvé</p>
              <p>• L'accès sera automatiquement débloqué après validation</p>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex space-x-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white'
              }`}
            >
              {isSubmitting ? '⏳ Soumission...' : `💳 Soumettre le paiement ($${amount})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Purchase History Modal Component
const PurchaseHistoryModal = ({ onClose }) => {
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPurchases();
  }, []);

  const fetchPurchases = async () => {
    try {
      const response = await axios.get(`${API}/my-purchases`);
      setPurchases(response.data);
    } catch (error) {
      console.error('Error fetching purchases:', error);
      alert('Erreur lors du chargement de l\'historique des achats');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'approved': return 'text-green-600 bg-green-100';
      case 'pending': return 'text-yellow-600 bg-yellow-100';
      case 'rejected': return 'text-red-600 bg-red-100';
      default: return 'text-gray-600 bg-gray-100';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'approved': return '✅ Approuvé';
      case 'pending': return '⏳ En attente';
      case 'rejected': return '❌ Rejeté';
      default: return status;
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">📊 Historique des Achats</h2>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6">
          {loading ? (
            <div className="text-center py-8">
              <div className="animate-spin text-4xl mb-4">⏳</div>
              <p className="text-gray-600">Chargement de l'historique...</p>
            </div>
          ) : purchases.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-6xl mb-4">🛒</div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun achat</h3>
              <p className="text-gray-600">Vous n'avez pas encore effectué d'achats.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {purchases.map((purchase) => (
                <div key={purchase.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center space-x-3 mb-2">
                        <h3 className="font-semibold text-gray-900">
                          {purchase.course_title || 'Formation inconnue'}
                        </h3>
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(purchase.status)}`}>
                          {getStatusLabel(purchase.status)}
                        </span>
                      </div>
                      
                      {purchase.chapter_title && (
                        <p className="text-sm text-gray-600 mb-1">
                          📖 Chapitre: {purchase.chapter_title}
                        </p>
                      )}
                      
                      <div className="text-sm text-gray-600 space-y-1">
                        <p>💰 Montant: ${purchase.amount}</p>
                        <p>📅 Date: {new Date(purchase.created_at).toLocaleDateString('fr-FR')}</p>
                        <p>🔄 Type: {purchase.purchase_type === 'full_course' ? 'Formation complète' : 'Chapitre individuel'}</p>
                        
                        {purchase.payment_transaction && (
                          <div className="mt-2 p-2 bg-gray-50 rounded text-xs">
                            <p>💳 Méthode: {purchase.payment_transaction.payment_method}</p>
                            {purchase.payment_transaction.phone_number && (
                              <p>📞 Téléphone: {purchase.payment_transaction.phone_number}</p>
                            )}
                            {purchase.payment_transaction.transaction_reference && (
                              <p>🔢 Référence: {purchase.payment_transaction.transaction_reference}</p>
                            )}
                            {purchase.approved_at && (
                              <p>✅ Approuvé le: {new Date(purchase.approved_at).toLocaleDateString('fr-FR')}</p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-6 py-4 rounded-b-xl border-t">
          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg transition duration-200"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Admin Payment Action Modal Component
const AdminPaymentModal = ({ payment, action, onClose, onSubmit }) => {
  const [adminNotes, setAdminNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    setIsSubmitting(true);
    await onSubmit(adminNotes);
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
        <div className={`px-6 py-4 rounded-t-xl ${
          action === 'approve' 
            ? 'bg-gradient-to-r from-green-500 to-emerald-500' 
            : 'bg-gradient-to-r from-red-500 to-red-600'
        } text-white`}>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">
              {action === 'approve' ? '✅ Approuver le Paiement' : '❌ Rejeter le Paiement'}
            </h2>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6">
          {/* Payment Details */}
          <div className="bg-gray-50 rounded-lg p-4 mb-6">
            <h3 className="font-semibold text-gray-900 mb-3">📋 Détails du Paiement</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Étudiant:</span>
                <span className="font-medium">{payment?.student_name || 'Inconnu'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Formation:</span>
                <span className="font-medium">{payment?.course_title || 'Inconnue'}</span>
              </div>
              {payment?.chapter_title && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Chapitre:</span>
                  <span className="font-medium">{payment.chapter_title}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-600">Montant:</span>
                <span className="font-bold text-green-600">${payment?.amount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Méthode:</span>
                <span className="font-medium">
                  {payment?.payment_transaction?.payment_method === 'orange_money' && '📱 Orange Money'}
                  {payment?.payment_transaction?.payment_method === 'mpesa' && '💸 M-Pesa'}
                  {payment?.payment_transaction?.payment_method === 'cash' && '💵 Espèces'}
                  {payment?.payment_transaction?.payment_method === 'other_mobile' && '📲 Autre Mobile'}
                </span>
              </div>
              {payment?.payment_transaction?.transaction_reference && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Référence:</span>
                  <span className="font-medium">{payment.payment_transaction.transaction_reference}</span>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                📝 Notes administrateur {action === 'reject' ? '*' : '(optionnel)'}
              </label>
              <textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                rows={4}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder={
                  action === 'approve' 
                    ? "Notes concernant l'approbation..." 
                    : "Raison du rejet (obligatoire)..."
                }
                required={action === 'reject'}
              />
            </div>

            <div className="flex space-x-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
                disabled={isSubmitting}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSubmitting || (action === 'reject' && !adminNotes.trim())}
                className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                  isSubmitting || (action === 'reject' && !adminNotes.trim())
                    ? 'bg-gray-400 text-white cursor-not-allowed'
                    : action === 'approve'
                    ? 'bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white'
                    : 'bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white'
                }`}
              >
                {isSubmitting ? '⏳ Traitement...' : (action === 'approve' ? '✅ Approuver' : '❌ Rejeter')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// Admin Course Pricing Modal Component
const AdminCoursePricingModal = ({ course, onClose, onSubmit }) => {
  const [fullPrice, setFullPrice] = useState(course?.full_price || 75);
  const [chapterPrice, setChapterPrice] = useState(course?.chapter_price || 15);
  const [isFree, setIsFree] = useState(course?.is_free || false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    setIsSubmitting(true);
    await onSubmit({
      full_price: parseFloat(fullPrice),
      chapter_price: parseFloat(chapterPrice),
      is_free: isFree
    });
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg">
        <div className="bg-gradient-to-r from-blue-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">💰 Configuration des Prix</h2>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-6">
            <h3 className="font-semibold text-gray-900 mb-2">📚 {course?.title}</h3>
            <p className="text-sm text-gray-600">{course?.description}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Free Course Toggle */}
            <div className="bg-gray-50 rounded-lg p-4">
              <label className="flex items-center space-x-3">
                <input
                  type="checkbox"
                  checked={isFree}
                  onChange={(e) => setIsFree(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <div>
                  <div className="font-medium text-gray-900">🆓 Formation gratuite</div>
                  <div className="text-sm text-gray-600">
                    Si activé, toute la formation sera accessible gratuitement
                  </div>
                </div>
              </label>
            </div>

            {!isFree && (
              <>
                {/* Full Course Price */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    💎 Prix de la formation complète ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={fullPrice}
                    onChange={(e) => setFullPrice(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="75.00"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Prix pour acheter tous les chapitres en une fois
                  </p>
                </div>

                {/* Chapter Price */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    📖 Prix par chapitre ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={chapterPrice}
                    onChange={(e) => setChapterPrice(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="15.00"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Prix pour acheter un chapitre individuellement
                  </p>
                </div>

                {/* Pricing Summary */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h4 className="font-semibold text-blue-900 mb-2">📊 Aperçu des Prix</h4>
                  <div className="text-sm text-blue-800 space-y-1">
                    <p>• Formation complète: ${fullPrice}</p>
                    <p>• Prix par chapitre: ${chapterPrice}</p>
                    <p>• Premier chapitre: Toujours gratuit</p>
                    {parseFloat(fullPrice) < parseFloat(chapterPrice) * 3 && (
                      <p className="text-orange-600 font-medium">
                        ⚠️ Le prix complet est très avantageux comparé à l'achat individuel
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            <div className="flex space-x-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
                disabled={isSubmitting}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                  isSubmitting
                    ? 'bg-gray-400 text-white cursor-not-allowed'
                    : 'bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white'
                }`}
              >
                {isSubmitting ? '⏳ Mise à jour...' : '💾 Sauvegarder'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// PDF Upload Modal Component
const PDFUploadModal = ({ lesson, onClose, onSuccess }) => {
  const [file, setFile] = useState(null);
  const [displayName, setDisplayName] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (selectedFile.type !== 'application/pdf') {
        alert('Seuls les fichiers PDF sont autorisés');
        return;
      }
      if (selectedFile.size > 20 * 1024 * 1024) { // 20MB
        alert('La taille du fichier ne doit pas dépasser 20MB');
        return;
      }
      setFile(selectedFile);
      // Suggérer un nom basé sur le nom du fichier
      if (!displayName) {
        const name = selectedFile.name.replace('.pdf', '');
        setDisplayName(name);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!file) {
      alert('Veuillez sélectionner un fichier PDF');
      return;
    }
    
    if (!displayName.trim()) {
      alert('Veuillez saisir un nom pour le support');
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('display_name', displayName.trim());

      await axios.post(`${API}/lessons/${lesson.id}/pdf-support`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      alert('Support PDF uploadé avec succès !');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error uploading PDF:', error);
      const errorMessage = error.response?.data?.detail || 'Erreur lors de l\'upload du fichier';
      alert(`Erreur : ${errorMessage}`);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="bg-gradient-to-r from-orange-500 to-red-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">📄 Ajouter un Support PDF</h2>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          <div className="mb-4">
            <h3 className="font-semibold text-gray-900 mb-2">📚 Leçon :</h3>
            <p className="text-gray-600 text-sm">{lesson.title}</p>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📄 Fichier PDF *
            </label>
            <input
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              required
            />
            <p className="text-xs text-gray-500 mt-1">
              Format accepté : PDF uniquement • Taille max : 20MB
            </p>
            {file && (
              <div className="mt-2 p-2 bg-green-50 border border-green-200 rounded text-sm">
                <span className="text-green-700">✓ Fichier sélectionné : {file.name}</span>
                <span className="text-gray-600 ml-2">({Math.round(file.size / 1024)} KB)</span>
              </div>
            )}
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📝 Nom du support *
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              placeholder="Ex: Cours théorique - Chapitre 1"
              required
            />
            <p className="text-xs text-gray-500 mt-1">
              Nom qui sera affiché aux étudiants
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <h4 className="font-semibold text-blue-900 mb-2">ℹ️ Informations</h4>
            <div className="text-sm text-blue-800 space-y-1">
              <p>• Le PDF sera accessible à tous les étudiants inscrits</p>
              <p>• Respectez les droits d'auteur et licences</p>
              <p>• Les étudiants pourront télécharger le fichier</p>
              <p>• Vous pourrez modifier ou supprimer ce support</p>
            </div>
          </div>

          <div className="flex space-x-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
              disabled={isUploading}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isUploading || !file || !displayName.trim()}
              className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                isUploading || !file || !displayName.trim()
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white'
              }`}
            >
              {isUploading ? '⏳ Upload en cours...' : '📄 Ajouter le Support'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Course PDFs List Modal Component
const CoursePDFsModal = ({ courseData, onClose, onDownload, onDelete, userRole }) => {
  if (!courseData) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-orange-500 to-red-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📄 Supports PDF du Cours</h2>
              <p className="text-orange-100 text-sm mt-1">{courseData.course_title}</p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6">
          {courseData.chapters.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-6xl mb-4">📚</div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun chapitre</h3>
              <p className="text-gray-600">Ce cours n'a pas encore de chapitres.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {courseData.chapters.map((chapter) => (
                <div key={chapter.chapter_id} className="border border-gray-200 rounded-lg">
                  <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
                    <h3 className="text-lg font-semibold text-gray-900">
                      📖 Chapitre {chapter.chapter_order}: {chapter.chapter_title}
                    </h3>
                  </div>
                  
                  <div className="p-4">
                    {chapter.lessons.length === 0 ? (
                      <p className="text-gray-500 text-sm">Aucune leçon dans ce chapitre</p>
                    ) : (
                      <div className="space-y-3">
                        {chapter.lessons.map((lesson) => (
                          <div 
                            key={lesson.lesson_id} 
                            className="flex items-center justify-between p-3 bg-white border border-gray-100 rounded-lg hover:bg-gray-50 transition-colors"
                          >
                            <div className="flex-1">
                              <div className="flex items-center space-x-3">
                                <span className="w-8 h-8 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-sm font-medium">
                                  {lesson.lesson_order}
                                </span>
                                <div>
                                  <h4 className="font-medium text-gray-900">{lesson.lesson_title}</h4>
                                  {lesson.access_required && (
                                    <span className="inline-block bg-orange-100 text-orange-700 px-2 py-1 rounded-full text-xs mt-1">
                                      🔒 Accès payant requis
                                    </span>
                                  )}
                                </div>
                              </div>
                              
                              {lesson.pdf_support && (
                                <div className="ml-11 mt-2 p-2 bg-green-50 border border-green-200 rounded">
                                  <div className="flex items-center space-x-2">
                                    <span className="text-green-600">📄</span>
                                    <span className="text-sm font-medium text-green-800">
                                      {lesson.pdf_support.display_name}
                                    </span>
                                  </div>
                                  <div className="text-xs text-green-600 mt-1">
                                    Ajouté le {new Date(lesson.pdf_support.upload_date).toLocaleDateString('fr-FR')}
                                    {lesson.pdf_support.teacher_name && ` par ${lesson.pdf_support.teacher_name}`}
                                    {lesson.pdf_support.file_size && ` • ${Math.round(lesson.pdf_support.file_size / 1024)} KB`}
                                  </div>
                                </div>
                              )}
                            </div>
                            
                            <div className="flex items-center space-x-2 ml-4">
                              {lesson.has_pdf ? (
                                <>
                                  {!lesson.access_required && (
                                    <button
                                      onClick={() => onDownload(lesson.lesson_id, lesson.pdf_support?.display_name)}
                                      className="bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-xs transition duration-200 flex items-center space-x-1"
                                    >
                                      <span>⬇️</span>
                                      <span>Télécharger</span>
                                    </button>
                                  )}
                                  
                                  {(userRole === 'teacher' || userRole === 'admin') && (
                                    <button
                                      onClick={() => onDelete(lesson.lesson_id, lesson.pdf_support?.display_name)}
                                      className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-xs transition duration-200 flex items-center space-x-1"
                                    >
                                      <span>🗑️</span>
                                      <span>Supprimer</span>
                                    </button>
                                  )}
                                </>
                              ) : (
                                <span className="text-gray-400 text-xs">Aucun support PDF</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-gray-50 px-6 py-4 rounded-b-xl border-t">
          <div className="flex justify-between items-center">
            <div className="text-sm text-gray-600">
              {courseData.chapters.reduce((total, chapter) => 
                total + chapter.lessons.filter(lesson => lesson.has_pdf).length, 0
              )} support(s) PDF disponible(s)
            </div>
            <button
              onClick={onClose}
              className="bg-orange-600 hover:bg-orange-700 text-white px-6 py-2 rounded-lg transition duration-200"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// QCM Creation Modal Component
const QCMCreationModal = ({ course, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState([
    { question_text: '', options: ['', '', '', ''], correct_answer: 0, points: 1, order: 1 }
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addQuestion = () => {
    setQuestions([...questions, {
      question_text: '',
      options: ['', '', '', ''],
      correct_answer: 0,
      points: 1,
      order: questions.length + 1
    }]);
  };

  const removeQuestion = (index) => {
    if (questions.length > 1) {
      const newQuestions = questions.filter((_, i) => i !== index);
      // Réorganiser les ordres
      newQuestions.forEach((q, i) => q.order = i + 1);
      setQuestions(newQuestions);
    }
  };

  const updateQuestion = (index, field, value) => {
    const newQuestions = [...questions];
    newQuestions[index][field] = value;
    setQuestions(newQuestions);
  };

  const updateOption = (questionIndex, optionIndex, value) => {
    const newQuestions = [...questions];
    newQuestions[questionIndex].options[optionIndex] = value;
    setQuestions(newQuestions);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!title.trim()) {
      alert('Veuillez saisir un titre pour l\'évaluation');
      return;
    }

    // Valider les questions
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question_text.trim()) {
        alert(`Question ${i + 1}: Veuillez saisir la question`);
        return;
      }
      if (q.options.some(opt => !opt.trim())) {
        alert(`Question ${i + 1}: Veuillez remplir toutes les options`);
        return;
      }
      if (q.points <= 0) {
        alert(`Question ${i + 1}: Le nombre de points doit être positif`);
        return;
      }
    }

    setIsSubmitting(true);

    try {
      await axios.post(`${API}/courses/${course.id}/qcm-evaluation`, {
        title: title.trim(),
        description: description.trim(),
        questions: questions
      });

      alert('✅ Évaluation QCM créée avec succès !');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error creating QCM:', error);
      const errorMessage = error.response?.data?.detail || 'Erreur lors de la création du QCM';
      alert(`❌ Erreur : ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-purple-500 to-indigo-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">🧠 Créer une Évaluation QCM</h2>
              <p className="text-purple-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Informations générales */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Titre de l'évaluation *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                placeholder="Ex: Évaluation finale - Module 1"
                disabled={isSubmitting}
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description (optionnelle)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                rows="3"
                placeholder="Description de l'évaluation..."
                disabled={isSubmitting}
              />
            </div>
          </div>

          {/* Questions */}
          <div className="border-t border-gray-200 pt-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Questions</h3>
              <button
                type="button"
                onClick={addQuestion}
                className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium flex items-center space-x-2"
                disabled={isSubmitting}
              >
                <span>➕</span>
                <span>Ajouter une question</span>
              </button>
            </div>

            <div className="space-y-6">
              {questions.map((question, qIndex) => (
                <div key={qIndex} className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="font-semibold text-gray-900">Question {qIndex + 1}</h4>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeQuestion(qIndex)}
                        className="text-red-600 hover:text-red-800 text-sm"
                        disabled={isSubmitting}
                      >
                        🗑️ Supprimer
                      </button>
                    )}
                  </div>

                  <div className="space-y-4">
                    {/* Question text */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Texte de la question *
                      </label>
                      <textarea
                        value={question.question_text}
                        onChange={(e) => updateQuestion(qIndex, 'question_text', e.target.value)}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        rows="2"
                        placeholder="Saisissez votre question..."
                        disabled={isSubmitting}
                      />
                    </div>

                    {/* Options */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Options de réponse
                      </label>
                      <div className="space-y-2">
                        {question.options.map((option, oIndex) => (
                          <div key={oIndex} className="flex items-center space-x-3">
                            <input
                              type="radio"
                              name={`correct-${qIndex}`}
                              checked={question.correct_answer === oIndex}
                              onChange={() => updateQuestion(qIndex, 'correct_answer', oIndex)}
                              className="text-purple-600"
                              disabled={isSubmitting}
                            />
                            <span className="w-6 h-6 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center text-sm font-medium">
                              {String.fromCharCode(65 + oIndex)}
                            </span>
                            <input
                              type="text"
                              value={option}
                              onChange={(e) => updateOption(qIndex, oIndex, e.target.value)}
                              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              placeholder={`Option ${String.fromCharCode(65 + oIndex)}`}
                              disabled={isSubmitting}
                            />
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-gray-500 mt-2">
                        Cochez la bonne réponse
                      </p>
                    </div>

                    {/* Points */}
                    <div className="w-32">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Points
                      </label>
                      <input
                        type="number"
                        value={question.points}
                        onChange={(e) => updateQuestion(qIndex, 'points', Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        min="1"
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex space-x-4 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white'
              }`}
            >
              {isSubmitting ? '⏳ Création...' : '🧠 Créer l\'Évaluation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// QCM View Modal Component
const QCMViewModal = ({ course, qcmEvaluation, user, onClose, onStartAttempt, formatTime, qcmTimer, qcmAttempt }) => {
  const [answers, setAnswers] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (qcmAttempt) {
      // Initialiser les réponses si une tentative est en cours
      setAnswers(qcmAttempt.answers || {});
    }
  }, [qcmAttempt]);

  const handleAnswerChange = (questionId, optionIndex) => {
    setAnswers(prev => ({
      ...prev,
      [questionId]: optionIndex
    }));
  };

  const handleStartAttempt = async () => {
    const result = await onStartAttempt(qcmEvaluation.id);
    if (result.success) {
      // L'attempt sera mis à jour par la fonction parent
    }
  };

  const handleSubmitAnswers = async () => {
    if (Object.keys(answers).length < qcmEvaluation.questions.length) {
      const confirmed = window.confirm(
        'Vous n\'avez pas répondu à toutes les questions. Voulez-vous vraiment soumettre ?'
      );
      if (!confirmed) return;
    }

    setIsSubmitting(true);
    try {
      const response = await axios.post(`${API}/qcm-attempts/${qcmAttempt.attempt_id}/submit`, {
        evaluation_id: qcmEvaluation.id,
        answers: answers
      });

      // Afficher les résultats
      alert(`🎯 Évaluation terminée !\n\nScore: ${response.data.score}/20\nStatut: ${response.data.is_passed ? 'Validé ✅' : 'Non validé ❌'}`);
      onClose();
    } catch (error) {
      console.error('Error submitting answers:', error);
      alert('❌ Erreur lors de la soumission : ' + (error.response?.data?.detail || error.message));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!qcmEvaluation) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-purple-500 to-indigo-500 text-white px-6 py-4 rounded-t-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">🧠 Évaluation QCM</h2>
              <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl">✕</button>
            </div>
          </div>
          <div className="p-8 text-center">
            <div className="text-6xl mb-4">📝</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune évaluation disponible</h3>
            <p className="text-gray-600">Aucune évaluation QCM n'a encore été créée pour ce cours.</p>
            <button onClick={onClose} className="mt-6 bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg transition duration-200">
              Fermer
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-purple-500 to-indigo-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">🧠 {qcmEvaluation.title}</h2>
              <p className="text-purple-100 text-sm mt-1">{course?.title}</p>
            </div>
            <div className="flex items-center space-x-4">
              {qcmTimer && (
                <div className="bg-white/20 backdrop-blur-sm px-3 py-1 rounded-lg">
                  <div className="text-sm font-medium">⏰ {formatTime(qcmTimer)}</div>
                </div>
              )}
              <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl" disabled={qcmAttempt && !isSubmitting}>
                ✕
              </button>
            </div>
          </div>
        </div>

        <div className="p-6">
          {qcmEvaluation.description && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-blue-800">{qcmEvaluation.description}</p>
            </div>
          )}

          {!qcmAttempt ? (
            // Avant de commencer l'évaluation
            <div className="text-center space-y-6">
              <div className="text-6xl">🎯</div>
              <h3 className="text-2xl font-semibold text-gray-900">Prêt à commencer ?</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-2xl mx-auto">
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
                  <div className="text-purple-600 font-semibold mb-1">⏰ Durée</div>
                  <div className="text-gray-700">1h30 maximum</div>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="text-blue-600 font-semibold mb-1">📝 Questions</div>
                  <div className="text-gray-700">{qcmEvaluation.questions?.length || 0} questions</div>
                </div>
                <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                  <div className="text-green-600 font-semibold mb-1">🎯 Seuil</div>
                  <div className="text-gray-700">10/20 minimum</div>
                </div>
              </div>

              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 max-w-2xl mx-auto">
                <div className="flex items-start space-x-3">
                  <div className="text-orange-600 text-xl">⚠️</div>
                  <div>
                    <div className="font-semibold text-orange-900 mb-1">Important</div>
                    <ul className="text-sm text-orange-800 space-y-1">
                      <li>• Une seule tentative autorisée</li>
                      <li>• L'évaluation se soumet automatiquement à la fin du temps</li>
                      <li>• Assurez-vous d'avoir une connexion stable</li>
                    </ul>
                  </div>
                </div>
              </div>

              <button
                onClick={handleStartAttempt}
                className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-8 py-4 rounded-xl text-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl"
              >
                🚀 Commencer l'évaluation
              </button>
            </div>
          ) : (
            // Pendant l'évaluation
            <div className="space-y-8">
              <div className="bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    <div className="w-12 h-12 bg-purple-500 rounded-xl flex items-center justify-center text-white text-xl">
                      🧠
                    </div>
                    <div>
                      <div className="font-semibold text-gray-900">Évaluation en cours</div>
                      <div className="text-sm text-gray-600">
                        Question {Object.keys(answers).length}/{qcmEvaluation.questions.length} répondues
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold text-purple-600">
                      {qcmTimer ? formatTime(qcmTimer) : '⏰'}
                    </div>
                    <div className="text-xs text-gray-500">Temps restant</div>
                  </div>
                </div>
              </div>

              {/* Questions */}
              <div className="space-y-6">
                {qcmEvaluation.questions.map((question, index) => (
                  <div key={question.id} className="bg-white border border-gray-200 rounded-lg p-6">
                    <div className="flex items-start space-x-4">
                      <div className="w-8 h-8 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0">
                        {index + 1}
                      </div>
                      <div className="flex-1">
                        <h4 className="text-lg font-semibold text-gray-900 mb-4">
                          {question.question_text}
                        </h4>
                        <div className="space-y-3">
                          {question.options.map((option, optionIndex) => (
                            <label
                              key={optionIndex}
                              className={`flex items-center space-x-3 p-3 rounded-lg cursor-pointer transition-colors ${
                                answers[question.id] === optionIndex
                                  ? 'bg-purple-50 border-2 border-purple-200'
                                  : 'hover:bg-gray-50 border-2 border-transparent'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`question-${question.id}`}
                                value={optionIndex}
                                checked={answers[question.id] === optionIndex}
                                onChange={() => handleAnswerChange(question.id, optionIndex)}
                                className="text-purple-600"
                                disabled={isSubmitting}
                              />
                              <span className="w-6 h-6 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center text-sm font-medium">
                                {String.fromCharCode(65 + optionIndex)}
                              </span>
                              <span className="flex-1 text-gray-700">{option}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Submit button */}
              <div className="sticky bottom-0 bg-white border-t border-gray-200 p-4 -m-6 mt-8">
                <div className="flex space-x-4">
                  <div className="flex-1 text-sm text-gray-600 py-3">
                    {Object.keys(answers).length}/{qcmEvaluation.questions.length} questions répondues
                  </div>
                  <button
                    onClick={handleSubmitAnswers}
                    disabled={isSubmitting}
                    className={`px-8 py-3 rounded-lg font-semibold transition-all duration-200 ${
                      isSubmitting
                        ? 'bg-gray-400 text-white cursor-not-allowed'
                        : 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white shadow-lg hover:shadow-xl'
                    }`}
                  >
                    {isSubmitting ? '⏳ Soumission...' : '📤 Soumettre l\'évaluation'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Practical Exercise Creation Modal Component
const PracticalExerciseModal = ({ course, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [file, setFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      const allowedTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
      if (!allowedTypes.includes(selectedFile.type)) {
        alert('Seuls les fichiers PDF, DOC et DOCX sont autorisés');
        return;
      }
      if (selectedFile.size > 20 * 1024 * 1024) { // 20MB
        alert('La taille du fichier ne doit pas dépasser 20MB');
        return;
      }
      setFile(selectedFile);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!title.trim()) {
      alert('Veuillez saisir un titre pour l\'exercice');
      return;
    }
    
    if (!file) {
      alert('Veuillez sélectionner un fichier d\'énoncé');
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('instructions', instructions.trim());
      formData.append('file', file);

      await axios.post(`${API}/courses/${course.id}/practical-exercise`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      alert('✅ Exercice pratique créé avec succès !');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error creating practical exercise:', error);
      const errorMessage = error.response?.data?.detail || 'Erreur lors de la création de l\'exercice';
      alert(`❌ Erreur : ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📋 Créer un Exercice Pratique</h2>
              <p className="text-green-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Titre de l'exercice *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="Ex: Projet final - Application web"
              disabled={isSubmitting}
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description (optionnelle)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              rows="3"
              placeholder="Description de l'exercice..."
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Instructions détaillées
            </label>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              rows="4"
              placeholder="Instructions détaillées pour les étudiants..."
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Fichier d'énoncé *
            </label>
            <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg">
              <div className="space-y-1 text-center">
                <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                  <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className="flex text-sm text-gray-600">
                  <label className="relative cursor-pointer bg-white rounded-md font-medium text-green-600 hover:text-green-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-green-500">
                    <span>Télécharger un fichier</span>
                    <input
                      type="file"
                      className="sr-only"
                      onChange={handleFileChange}
                      accept=".pdf,.doc,.docx"
                      disabled={isSubmitting}
                    />
                  </label>
                </div>
                <p className="text-xs text-gray-500">PDF, DOC, DOCX jusqu'à 20MB</p>
              </div>
            </div>
            {file && (
              <div className="mt-2 text-sm text-green-600">
                ✅ Fichier sélectionné: {file.name}
              </div>
            )}
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-start space-x-3">
              <div className="text-blue-600 text-xl">ℹ️</div>
              <div>
                <div className="font-semibold text-blue-900 mb-1">À propos des exercices pratiques</div>
                <ul className="text-sm text-blue-800 space-y-1">
                  <li>• Les étudiants soumettront leurs travaux en format PDF uniquement</li>
                  <li>• Vous pourrez télécharger les soumissions et les noter manuellement</li>
                  <li>• Un fichier corrigé peut être renvoyé aux étudiants</li>
                  <li>• Seuil de validation: 10/20 minimum</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex space-x-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white'
              }`}
            >
              {isSubmitting ? '⏳ Création...' : '📋 Créer l\'Exercice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Exercise Submission Modal Component
const ExerciseSubmissionModal = ({ course, practicalExercise, onClose, onSuccess }) => {
  const [file, setFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [submission, setSubmission] = useState(null);
  const { user } = useAuth();

  useEffect(() => {
    checkExistingSubmission();
  }, [practicalExercise]);

  const checkExistingSubmission = async () => {
    if (!practicalExercise) return;
    
    try {
      // Vérifier s'il y a déjà une soumission
      const response = await axios.get(`${API}/courses/${course.id}/exercise-submissions`);
      const userSubmission = response.data.find(sub => sub.student_id === user?.id);
      if (userSubmission) {
        setHasSubmitted(true);
        setSubmission(userSubmission);
      }
    } catch (error) {
      console.error('Error checking submission:', error);
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (selectedFile.type !== 'application/pdf') {
        alert('Seuls les fichiers PDF sont autorisés pour les soumissions');
        return;
      }
      if (selectedFile.size > 20 * 1024 * 1024) { // 20MB
        alert('La taille du fichier ne doit pas dépasser 20MB');
        return;
      }
      setFile(selectedFile);
    }
  };

  const handleDownloadExercise = async () => {
    if (!practicalExercise) return;
    
    try {
      const response = await axios.get(`${API}/practical-exercises/${practicalExercise.id}/download`, {
        responseType: 'blob'
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${practicalExercise.title}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading exercise:', error);
      alert('❌ Erreur lors du téléchargement de l\'énoncé');
    }
  };

  const handleDownloadSubmission = async () => {
    if (!submission) return;
    
    try {
      const response = await axios.get(`${API}/exercise-submissions/${submission.id}/download`, {
        responseType: 'blob'
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Ma_soumission_${practicalExercise.title}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading submission:', error);
      alert('❌ Erreur lors du téléchargement de votre soumission');
    }
  };

  const handleDownloadCorrection = async () => {
    if (!submission?.corrected_file_path) return;
    
    try {
      const response = await axios.get(`${API}/exercise-submissions/${submission.id}/download?type=corrected`, {
        responseType: 'blob'
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Correction_${practicalExercise.title}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading correction:', error);
      alert('❌ Erreur lors du téléchargement de la correction');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!file) {
      alert('Veuillez sélectionner un fichier PDF à soumettre');
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      await axios.post(`${API}/practical-exercises/${practicalExercise.id}/submit`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      alert('✅ Exercice soumis avec succès !');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error submitting exercise:', error);
      const errorMessage = error.response?.data?.detail || 'Erreur lors de la soumission';
      alert(`❌ Erreur : ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!practicalExercise) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-6 py-4 rounded-t-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">📋 Exercice Pratique</h2>
              <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl">✕</button>
            </div>
          </div>
          <div className="p-8 text-center">
            <div className="text-6xl mb-4">📝</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucun exercice disponible</h3>
            <p className="text-gray-600">Aucun exercice pratique n'a encore été créé pour ce cours.</p>
            <button onClick={onClose} className="mt-6 bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded-lg transition duration-200">
              Fermer
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📋 {practicalExercise.title}</h2>
              <p className="text-green-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl" disabled={isSubmitting}>
              ✕
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Description de l'exercice */}
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <h3 className="font-semibold text-green-900 mb-2">Description</h3>
            <p className="text-green-800">{practicalExercise.description || "Consultez l'énoncé pour plus de détails."}</p>
            {practicalExercise.instructions && (
              <div className="mt-3">
                <h4 className="font-medium text-green-900 mb-1">Instructions</h4>
                <p className="text-sm text-green-700">{practicalExercise.instructions}</p>
              </div>
            )}
          </div>

          {/* Télécharger l'énoncé */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-blue-900 mb-1">📄 Énoncé de l'exercice</h3>
                <p className="text-sm text-blue-700">Téléchargez l'énoncé complet pour commencer</p>
              </div>
              <button
                onClick={handleDownloadExercise}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2"
              >
                <span>⬇️</span>
                <span>Télécharger</span>
              </button>
            </div>
          </div>

          {hasSubmitted ? (
            // Affichage de la soumission existante
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
              <div className="flex items-center space-x-3 mb-4">
                <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
                  <span className="text-2xl">✅</span>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">Exercice soumis</h3>
                  <p className="text-sm text-gray-600">
                    Soumis le {new Date(submission?.submitted_at).toLocaleDateString('fr-FR')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="bg-white rounded-lg p-4 border border-gray-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-gray-900">Ma soumission</h4>
                      <p className="text-sm text-gray-600">Fichier PDF soumis</p>
                    </div>
                    <button
                      onClick={handleDownloadSubmission}
                      className="bg-gray-600 hover:bg-gray-700 text-white px-3 py-1 rounded text-sm transition duration-200"
                    >
                      📥 Télécharger
                    </button>
                  </div>
                </div>

                {submission?.corrected_file_path && (
                  <div className="bg-white rounded-lg p-4 border border-purple-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium text-purple-900">Correction</h4>
                        <p className="text-sm text-purple-600">Fichier corrigé</p>
                      </div>
                      <button
                        onClick={handleDownloadCorrection}
                        className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-1 rounded text-sm transition duration-200"
                      >
                        📥 Télécharger
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Statut de notation */}
              <div className="bg-white rounded-lg p-4 border border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium text-gray-900">Statut de l'évaluation</h4>
                    {submission?.score !== null ? (
                      <div className="mt-2">
                        <div className="flex items-center space-x-4">
                          <div className={`text-2xl font-bold ${submission.is_passed ? 'text-green-600' : 'text-red-600'}`}>
                            {submission.score}/20
                          </div>
                          <div className={`px-3 py-1 rounded-full text-sm font-medium ${
                            submission.is_passed 
                              ? 'bg-green-100 text-green-800' 
                              : 'bg-red-100 text-red-800'
                          }`}>
                            {submission.is_passed ? '✅ Validé' : '❌ Non validé'}
                          </div>
                        </div>
                        {submission.feedback && (
                          <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded">
                            <h5 className="font-medium text-blue-900 mb-1">Commentaires du professeur</h5>
                            <p className="text-sm text-blue-800">{submission.feedback}</p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2">
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-yellow-400 rounded-full animate-pulse"></div>
                          <span className="text-yellow-600 font-medium">En attente de correction</span>
                        </div>
                        <p className="text-sm text-gray-600 mt-1">Votre professeur n'a pas encore corrigé cet exercice.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            // Formulaire de soumission
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                <div className="flex items-start space-x-3">
                  <div className="text-orange-600 text-xl">⚠️</div>
                  <div>
                    <div className="font-semibold text-orange-900 mb-1">Instructions de soumission</div>
                    <ul className="text-sm text-orange-800 space-y-1">
                      <li>• Format accepté : PDF uniquement</li>
                      <li>• Taille maximum : 20MB</li>
                      <li>• Une seule soumission autorisée</li>
                      <li>• Assurez-vous que votre nom figure dans le document</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Votre fichier de réponse *
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg">
                  <div className="space-y-1 text-center">
                    <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                      <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <div className="flex text-sm text-gray-600">
                      <label className="relative cursor-pointer bg-white rounded-md font-medium text-green-600 hover:text-green-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-green-500">
                        <span>Sélectionner un fichier PDF</span>
                        <input
                          type="file"
                          className="sr-only"
                          onChange={handleFileChange}
                          accept=".pdf"
                          disabled={isSubmitting}
                        />
                      </label>
                    </div>
                    <p className="text-xs text-gray-500">PDF jusqu'à 20MB</p>
                  </div>
                </div>
                {file && (
                  <div className="mt-2 text-sm text-green-600">
                    ✅ Fichier sélectionné: {file.name}
                  </div>
                )}
              </div>

              <div className="flex space-x-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
                  disabled={isSubmitting}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !file}
                  className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                    isSubmitting || !file
                      ? 'bg-gray-400 text-white cursor-not-allowed'
                      : 'bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white'
                  }`}
                >
                  {isSubmitting ? '⏳ Soumission...' : '📤 Soumettre l\'exercice'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

// Final Evaluation Status Modal Component
const FinalEvaluationStatusModal = ({ course, finalStatus, onClose }) => {
  if (!finalStatus) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">📊 Statut d'Évaluation Finale</h2>
              <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl">✕</button>
            </div>
          </div>
          <div className="p-8 text-center">
            <div className="text-6xl mb-4">📋</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune évaluation commencée</h3>
            <p className="text-gray-600">Vous n'avez pas encore commencé les évaluations pour ce cours.</p>
            <button onClick={onClose} className="mt-6 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg transition duration-200">
              Fermer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const getStatusColor = (passed) => {
    if (passed === true) return 'text-green-600 bg-green-50 border-green-200';
    if (passed === false) return 'text-red-600 bg-red-50 border-red-200';
    return 'text-yellow-600 bg-yellow-50 border-yellow-200';
  };

  const getStatusIcon = (passed) => {
    if (passed === true) return '✅';
    if (passed === false) return '❌';
    return '⏳';
  };

  const getStatusText = (passed) => {
    if (passed === true) return 'Validé';
    if (passed === false) return 'Non validé';
    return 'En attente';
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📊 Statut d'Évaluation Finale</h2>
              <p className="text-indigo-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl">✕</button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Résumé global */}
          <div className={`rounded-xl p-6 border-2 ${
            finalStatus.course_validated 
              ? 'bg-gradient-to-r from-green-50 to-emerald-50 border-green-200' 
              : finalStatus.final_average !== null
                ? 'bg-gradient-to-r from-red-50 to-orange-50 border-red-200'
                : 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200'
          }`}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-4">
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl ${
                  finalStatus.course_validated 
                    ? 'bg-green-500 text-white' 
                    : finalStatus.final_average !== null
                      ? 'bg-red-500 text-white'
                      : 'bg-blue-500 text-white'
                }`}>
                  {finalStatus.course_validated ? '🎉' : finalStatus.final_average !== null ? '📊' : '⏳'}
                </div>
                <div>
                  <h3 className={`text-2xl font-bold ${
                    finalStatus.course_validated 
                      ? 'text-green-900' 
                      : finalStatus.final_average !== null
                        ? 'text-red-900'
                        : 'text-blue-900'
                  }`}>
                    {finalStatus.course_validated 
                      ? 'Cours Validé !' 
                      : finalStatus.final_average !== null
                        ? 'Cours Non Validé'
                        : 'Évaluations en Cours'
                    }
                  </h3>
                  <p className={`${
                    finalStatus.course_validated 
                      ? 'text-green-700' 
                      : finalStatus.final_average !== null
                        ? 'text-red-700'
                        : 'text-blue-700'
                  }`}>
                    {finalStatus.final_average !== null 
                      ? `Moyenne finale: ${finalStatus.final_average}/20`
                      : 'Complétez toutes les évaluations pour voir votre moyenne'
                    }
                  </p>
                </div>
              </div>
              {finalStatus.final_average !== null && (
                <div className={`text-4xl font-bold ${
                  finalStatus.course_validated ? 'text-green-600' : 'text-red-600'
                }`}>
                  {finalStatus.final_average}/20
                </div>
              )}
            </div>

            {finalStatus.course_validated && (
              <div className="bg-white/50 backdrop-blur-sm rounded-lg p-4">
                <div className="flex items-center space-x-3">
                  <span className="text-2xl">🎓</span>
                  <div>
                    <h4 className="font-semibold text-green-900">Félicitations !</h4>
                    <p className="text-sm text-green-700">
                      Vous avez validé ce cours avec succès. Votre certificat est disponible.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Détails des évaluations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* QCM Evaluation */}
            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center text-xl">
                    🧠
                  </div>
                  <div>
                    <h4 className="text-lg font-semibold text-gray-900">QCM d'évaluation</h4>
                    <p className="text-sm text-gray-600">Questions à choix multiples</p>
                  </div>
                </div>
                <div className={`px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(finalStatus.qcm_passed)}`}>
                  <span className="mr-1">{getStatusIcon(finalStatus.qcm_passed)}</span>
                  {getStatusText(finalStatus.qcm_passed)}
                </div>
              </div>

              <div className="space-y-3">
                {finalStatus.qcm_score !== null ? (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Score obtenu:</span>
                      <span className={`text-xl font-bold ${finalStatus.qcm_passed ? 'text-green-600' : 'text-red-600'}`}>
                        {finalStatus.qcm_score}/20
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Seuil de validation:</span>
                      <span className="text-gray-900 font-medium">10/20</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div 
                        className={`h-3 rounded-full ${finalStatus.qcm_passed ? 'bg-green-500' : 'bg-red-500'}`}
                        style={{ width: `${Math.min((finalStatus.qcm_score / 20) * 100, 100)}%` }}
                      ></div>
                    </div>
                  </>
                ) : finalStatus.qcm_completed ? (
                  <div className="text-center py-4">
                    <div className="text-yellow-600 mb-2">⏳</div>
                    <p className="text-sm text-yellow-700">QCM terminé, en attente des résultats</p>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <div className="text-gray-400 mb-2">🧠</div>
                    <p className="text-sm text-gray-600">QCM pas encore commencé</p>
                  </div>
                )}
              </div>
            </div>

            {/* Practical Exercise */}
            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center text-xl">
                    📋
                  </div>
                  <div>
                    <h4 className="text-lg font-semibold text-gray-900">Exercice pratique</h4>
                    <p className="text-sm text-gray-600">Travail à rendre</p>
                  </div>
                </div>
                <div className={`px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(finalStatus.exercise_passed)}`}>
                  <span className="mr-1">{getStatusIcon(finalStatus.exercise_passed)}</span>
                  {getStatusText(finalStatus.exercise_passed)}
                </div>
              </div>

              <div className="space-y-3">
                {finalStatus.exercise_score !== null ? (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Score obtenu:</span>
                      <span className={`text-xl font-bold ${finalStatus.exercise_passed ? 'text-green-600' : 'text-red-600'}`}>
                        {finalStatus.exercise_score}/20
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Seuil de validation:</span>
                      <span className="text-gray-900 font-medium">10/20</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div 
                        className={`h-3 rounded-full ${finalStatus.exercise_passed ? 'bg-green-500' : 'bg-red-500'}`}
                        style={{ width: `${Math.min((finalStatus.exercise_score / 20) * 100, 100)}%` }}
                      ></div>
                    </div>
                  </>
                ) : finalStatus.exercise_submitted ? (
                  <div className="text-center py-4">
                    <div className="text-yellow-600 mb-2">⏳</div>
                    <p className="text-sm text-yellow-700">Exercice soumis, en attente de correction</p>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <div className="text-gray-400 mb-2">📋</div>
                    <p className="text-sm text-gray-600">Exercice pas encore soumis</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Critères de validation */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-start space-x-3">
              <div className="text-blue-600 text-xl">ℹ️</div>
              <div>
                <h5 className="font-semibold text-blue-900 mb-2">Critères de validation du cours</h5>
                <ul className="text-sm text-blue-800 space-y-1">
                  <li>• Obtenir au minimum 10/20 au QCM d'évaluation</li>
                  <li>• Obtenir au minimum 10/20 à l'exercice pratique</li>
                  <li>• Moyenne finale ≥ 10/20 (calculée: (QCM + Exercice) / 2)</li>
                  <li>• Compléter tous les chapitres avant d'accéder aux évaluations</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Historique */}
          {(finalStatus.qcm_completed || finalStatus.exercise_submitted) && (
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
              <h5 className="font-semibold text-gray-900 mb-3">📅 Historique</h5>
              <div className="space-y-2 text-sm">
                {finalStatus.qcm_completed && (
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 bg-purple-400 rounded-full"></span>
                    <span className="text-gray-600">
                      QCM terminé le {new Date(finalStatus.updated_at).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                )}
                {finalStatus.exercise_submitted && (
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 bg-green-400 rounded-full"></span>
                    <span className="text-gray-600">
                      Exercice soumis le {new Date(finalStatus.updated_at).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-gray-50 rounded-b-xl">
          <button
            onClick={onClose}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-lg transition duration-200 font-medium"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

// Exercise Grading Modal Component
const ExerciseGradingModal = ({ course, submissions, onClose, onSuccess }) => {
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [correctedFile, setCorrectedFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (selectedFile.type !== 'application/pdf') {
        alert('Seuls les fichiers PDF sont autorisés pour les corrections');
        return;
      }
      if (selectedFile.size > 20 * 1024 * 1024) { // 20MB
        alert('La taille du fichier ne doit pas dépasser 20MB');
        return;
      }
      setCorrectedFile(selectedFile);
    }
  };

  const handleDownloadSubmission = async (submission) => {
    try {
      const response = await axios.get(`${API}/exercise-submissions/${submission.id}/download`, {
        responseType: 'blob'
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Soumission_${submission.student_name}_${course.title}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading submission:', error);
      alert('❌ Erreur lors du téléchargement de la soumission');
    }
  };

  const handleStartGrading = (submission) => {
    setSelectedSubmission(submission);
    setScore(submission.score || '');
    setFeedback(submission.feedback || '');
    setCorrectedFile(null);
  };

  const handleSubmitGrading = async (e) => {
    e.preventDefault();
    
    if (!selectedSubmission) return;
    
    const numericScore = parseFloat(score);
    if (isNaN(numericScore) || numericScore < 0 || numericScore > 20) {
      alert('Veuillez saisir une note valide entre 0 et 20');
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('score', numericScore.toString());
      formData.append('feedback', feedback.trim());
      if (correctedFile) {
        formData.append('corrected_file', correctedFile);
      }

      await axios.post(`${API}/exercise-submissions/${selectedSubmission.id}/grade`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      alert('✅ Correction enregistrée avec succès !');
      setSelectedSubmission(null);
      setScore('');
      setFeedback('');
      setCorrectedFile(null);
      onSuccess();
    } catch (error) {
      console.error('Error submitting grading:', error);
      const errorMessage = error.response?.data?.detail || 'Erreur lors de l\'enregistrement de la correction';
      alert(`❌ Erreur : ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!submissions || submissions.length === 0) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">📊 Correction des Exercices</h2>
              <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl">✕</button>
            </div>
          </div>
          <div className="p-8 text-center">
            <div className="text-6xl mb-4">📝</div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Aucune soumission</h3>
            <p className="text-gray-600">Aucun étudiant n'a encore soumis d'exercice pour ce cours.</p>
            <button onClick={onClose} className="mt-6 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg transition duration-200">
              Fermer
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto">
        <div className="bg-gradient-to-r from-indigo-500 to-purple-500 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📊 Correction des Exercices</h2>
              <p className="text-indigo-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl" disabled={isSubmitting}>
              ✕
            </button>
          </div>
        </div>

        <div className="p-6">
          {selectedSubmission ? (
            // Mode correction
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setSelectedSubmission(null)}
                  className="flex items-center space-x-2 text-gray-600 hover:text-gray-800"
                >
                  <span>←</span>
                  <span>Retour à la liste</span>
                </button>
                <div className="text-sm text-gray-500">
                  Soumis le {new Date(selectedSubmission.submitted_at).toLocaleDateString('fr-FR')}
                </div>
              </div>

              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-6">
                <div className="flex items-center space-x-4 mb-4">
                  <div className="w-12 h-12 bg-blue-500 rounded-xl flex items-center justify-center text-white text-xl">
                    👨‍🎓
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-blue-900">{selectedSubmission.student_name}</h3>
                    <p className="text-blue-700">{selectedSubmission.student_email}</p>
                  </div>
                </div>
                
                <button
                  onClick={() => handleDownloadSubmission(selectedSubmission)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2"
                >
                  <span>📥</span>
                  <span>Télécharger la soumission</span>
                </button>
              </div>

              <form onSubmit={handleSubmitGrading} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Note sur 20 *
                    </label>
                    <input
                      type="number"
                      value={score}
                      onChange={(e) => setScore(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                      placeholder="Ex: 15.5"
                      min="0"
                      max="20"
                      step="0.5"
                      disabled={isSubmitting}
                      required
                    />
                    <p className="text-xs text-gray-500 mt-1">Seuil de validation: 10/20</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Fichier corrigé (optionnel)
                    </label>
                    <div className="mt-1">
                      <label className="relative cursor-pointer bg-white border border-gray-300 rounded-lg px-4 py-2 flex items-center space-x-2 hover:bg-gray-50">
                        <span className="text-indigo-600">📄</span>
                        <span className="text-sm text-gray-600">
                          {correctedFile ? correctedFile.name : 'Sélectionner un PDF'}
                        </span>
                        <input
                          type="file"
                          className="sr-only"
                          onChange={handleFileChange}
                          accept=".pdf"
                          disabled={isSubmitting}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Commentaires et feedback
                  </label>
                  <textarea
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    rows="4"
                    placeholder="Vos commentaires pour l'étudiant..."
                    disabled={isSubmitting}
                  />
                </div>

                <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                  <div className="flex items-start space-x-3">
                    <div className="text-orange-600 text-xl">⚠️</div>
                    <div>
                      <div className="font-semibold text-orange-900 mb-1">Information</div>
                      <ul className="text-sm text-orange-800 space-y-1">
                        <li>• La note sera automatiquement prise en compte dans l'évaluation finale</li>
                        <li>• L'étudiant recevra une notification de la correction</li>
                        <li>• Le fichier corrigé sera accessible à l'étudiant s'il est fourni</li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="flex space-x-4">
                  <button
                    type="button"
                    onClick={() => setSelectedSubmission(null)}
                    className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
                    disabled={isSubmitting}
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                      isSubmitting
                        ? 'bg-gray-400 text-white cursor-not-allowed'
                        : 'bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white'
                    }`}
                  >
                    {isSubmitting ? '⏳ Enregistrement...' : '✅ Enregistrer la correction'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            // Liste des soumissions
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-semibold text-gray-900">
                  Soumissions à corriger ({submissions.length})
                </h3>
                <div className="text-sm text-gray-500">
                  {submissions.filter(s => s.score !== null).length} corrigées / {submissions.length} soumises
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {submissions.map((submission, index) => (
                  <div key={submission.id} className="bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-4">
                        <div className="w-10 h-10 bg-gradient-to-r from-blue-400 to-purple-500 rounded-full flex items-center justify-center text-white font-semibold">
                          {submission.student_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="font-semibold text-gray-900">{submission.student_name}</h4>
                          <p className="text-sm text-gray-600">{submission.student_email}</p>
                          <p className="text-xs text-gray-500">
                            Soumis le {new Date(submission.submitted_at).toLocaleDateString('fr-FR')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3">
                        {submission.score !== null ? (
                          <div className="flex items-center space-x-2">
                            <div className={`px-3 py-1 rounded-full text-sm font-medium ${
                              submission.is_passed 
                                ? 'bg-green-100 text-green-800' 
                                : 'bg-red-100 text-red-800'
                            }`}>
                              {submission.score}/20
                            </div>
                            <span className={`text-sm ${submission.is_passed ? 'text-green-600' : 'text-red-600'}`}>
                              {submission.is_passed ? '✅ Validé' : '❌ Non validé'}
                            </span>
                          </div>
                        ) : (
                          <div className="px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-sm font-medium">
                            ⏳ À corriger
                          </div>
                        )}
                        
                        <div className="flex space-x-2">
                          <button
                            onClick={() => handleDownloadSubmission(submission)}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-sm transition duration-200"
                          >
                            📥 Télécharger
                          </button>
                          <button
                            onClick={() => handleStartGrading(submission)}
                            className={`px-3 py-1 rounded text-sm transition duration-200 ${
                              submission.score !== null
                                ? 'bg-purple-600 hover:bg-purple-700 text-white'
                                : 'bg-green-600 hover:bg-green-700 text-white'
                            }`}
                          >
                            {submission.score !== null ? '✏️ Modifier' : '📝 Corriger'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Create Live Session Modal Component
const CreateLiveModal = ({ course, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledStart, setScheduledStart] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!title.trim()) {
      alert('Veuillez saisir un titre pour la session live');
      return;
    }

    setIsSubmitting(true);

    try {
      const sessionData = {
        title: title.trim(),
        description: description.trim(),
        course_id: course.id,
        scheduled_start: scheduledStart ? new Date(scheduledStart).toISOString() : null,
        scheduled_end: null, // Peut être ajouté plus tard
        max_participants: 100,
        enable_chat: true,
        enable_reactions: true,
        enable_polls: true,
        enable_qa: true,
        enable_screen_share: true,
        enable_recording: true
      };

      const response = await axios.post(`${API}/live-sessions`, sessionData);
      
      if (response.data) {
        alert('✅ Session live créée avec succès !');
        onSuccess();
        onClose();
      }
    } catch (error) {
      console.error('Error creating live session:', error);
      
      let errorMessage = 'Erreur lors de la création de la session';
      
      // Gestion détaillée des différents types d'erreurs
      if (error.response) {
        // Erreur du serveur avec réponse
        if (error.response.data) {
          if (typeof error.response.data === 'string') {
            errorMessage = error.response.data;
          } else if (error.response.data.detail) {
            errorMessage = error.response.data.detail;
          } else if (error.response.data.message) {
            errorMessage = error.response.data.message;
          } else {
            errorMessage = `Erreur serveur (${error.response.status})`;
          }
        } else {
          errorMessage = `Erreur HTTP ${error.response.status}`;
        }
      } else if (error.request) {
        // Erreur réseau
        errorMessage = 'Erreur de connexion au serveur';
      } else if (error.message) {
        // Autre erreur
        errorMessage = error.message;
      }
      
      alert(`❌ Erreur : ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Date minimale pour la programmation (maintenant + 5 minutes)
  const minDateTime = new Date();
  minDateTime.setMinutes(minDateTime.getMinutes() + 5);
  const minDateTimeString = minDateTime.toISOString().slice(0, 16);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
        <div className="bg-gradient-to-r from-red-500 to-pink-600 text-white px-6 py-4 rounded-t-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">📹 Créer une Session Live</h2>
              <p className="text-red-100 text-sm mt-1">{course?.title}</p>
            </div>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 text-2xl"
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📝 Titre de la session *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              placeholder="Ex: Introduction à l'Intelligence Artificielle"
              disabled={isSubmitting}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              📄 Description (optionnelle)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              rows="4"
              placeholder="Décrivez le contenu de votre session live..."
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              ⏰ Programmation (optionnelle)
            </label>
            <input
              type="datetime-local"
              value={scheduledStart}
              onChange={(e) => setScheduledStart(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              min={minDateTimeString}
              disabled={isSubmitting}
            />
            <p className="text-xs text-gray-500 mt-1">
              Laissez vide pour démarrer immédiatement, ou programmez pour plus tard
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-semibold text-blue-900 mb-2">ℹ️ Informations</h4>
            <div className="text-sm text-blue-800 space-y-1">
              <p>• Les étudiants inscrits au cours pourront rejoindre la session</p>
              <p>• Vous pourrez partager votre écran et gérer les participants</p>
              <p>• La session sera enregistrée automatiquement</p>
              <p>• Chat, réactions et sondages seront disponibles</p>
            </div>
          </div>

          <div className="flex space-x-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-200 ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700 text-white'
              }`}
            >
              {isSubmitting ? '⏳ Création...' : '📹 Créer la Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Live Interface Modal Component (Jitsi Integration)
const LiveInterfaceModal = ({ session, onClose, user }) => {
  const [jitsiAPI, setJitsiAPI] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [newChatMessage, setNewChatMessage] = useState('');
  const [polls, setPolls] = useState([]);
  const [showChat, setShowChat] = useState(true);
  const [showPolls, setShowPolls] = useState(false);
  const [showQA, setShowQA] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const [qaQuestions, setQAQuestions] = useState([]);
  const [newQuestion, setNewQuestion] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [realTimeInterval, setRealTimeInterval] = useState(null);

  useEffect(() => {
    // Rejoindre automatiquement la session backend dès l'ouverture
    joinLiveSessionBackend();
    
    // Timeout global pour l'initialisation complète
    const globalTimeout = setTimeout(() => {
      console.warn('Global initialization timeout - activating fallback mode');
      setIsLoading(false);
      fetchChatMessages();
      fetchParticipants();
      fetchPolls();
      fetchQAQuestions();
      startRealTimeUpdates();
    }, 8000); // 8 secondes maximum pour tout le processus
    
    // Charger le SDK Jitsi Meet
    if (!window.JitsiMeetExternalAPI) {
      const script = document.createElement('script');
      script.src = 'https://meet.jit.si/external_api.js';
      
      // Timeout pour le chargement du script
      const scriptTimeout = setTimeout(() => {
        console.warn('Jitsi script loading timeout - using fallback');
        clearTimeout(globalTimeout);
        setIsLoading(false);
        fetchChatMessages();
        fetchParticipants();
        fetchPolls();
        fetchQAQuestions();
        startRealTimeUpdates();
      }, 5000);
      
      script.onload = () => {
        console.log('Jitsi script loaded successfully');
        clearTimeout(scriptTimeout);
        clearTimeout(globalTimeout);
        initJitsi();
      };
      
      script.onerror = () => {
        console.error('Failed to load Jitsi script - using fallback mode');
        clearTimeout(scriptTimeout);
        clearTimeout(globalTimeout);
        setIsLoading(false);
        fetchChatMessages();
        fetchParticipants();
        fetchPolls();
        fetchQAQuestions();
        startRealTimeUpdates();
      };
      
      document.head.appendChild(script);
    } else {
      clearTimeout(globalTimeout);
      initJitsi();
    }

    return () => {
      // Nettoyer les ressources
      if (jitsiAPI) {
        jitsiAPI.dispose();
      }
      if (realTimeInterval) {
        clearInterval(realTimeInterval);
      }
      // Quitter la session backend
      leaveLiveSessionBackend();
    };
  }, []);

  // Fonctions backend pour les participants
  const joinLiveSessionBackend = async () => {
    try {
      await axios.post(`${API}/live-sessions/${session.id}/join`);
      fetchParticipants();
    } catch (error) {
      console.error('Error joining session backend:', error);
    }
  };

  const leaveLiveSessionBackend = async () => {
    try {
      await axios.post(`${API}/live-sessions/${session.id}/leave`);
    } catch (error) {
      console.error('Error leaving session backend:', error);
    }
  };

  // Système de mise à jour en temps réel
  const startRealTimeUpdates = () => {
    const interval = setInterval(() => {
      fetchChatMessages();
      fetchParticipants();
      fetchPolls();
      fetchQAQuestions();
    }, 3000); // Mise à jour toutes les 3 secondes
    
    setRealTimeInterval(interval);
  };

  const initJitsi = () => {
    try {
      // Timeout plus court et activation immédiate du fallback
      const timeout = setTimeout(() => {
        console.warn('Jitsi taking too long to load, activating fallback mode');
        setIsLoading(false);
        // Initialiser les données même sans Jitsi
        fetchChatMessages();
        fetchParticipants();
        fetchPolls();
        fetchQAQuestions();
        startRealTimeUpdates();
      }, 5000); // Réduit à 5 secondes au lieu de 10

      // Vérifier si Jitsi est disponible
      if (typeof window.JitsiMeetExternalAPI === 'undefined') {
        console.warn('Jitsi Meet API not available, using fallback mode');
        clearTimeout(timeout);
        setIsLoading(false);
        fetchChatMessages();
        fetchParticipants();
        fetchPolls();
        fetchQAQuestions();
        startRealTimeUpdates();
        return;
      }

      const domain = 'meet.jit.si';
      const options = {
        roomName: `PerfectTraining_${session?.id || 'test'}`,
        width: '100%',
        height: 500,
        parentNode: document.getElementById('jitsi-container'),
        configOverwrite: {
          startWithAudioMuted: true,
          startWithVideoMuted: false,
          enableWelcomePage: false,
          prejoinPageEnabled: false,
          disableThirdPartyRequests: true,
        },
        interfaceConfigOverwrite: {
          TOOLBAR_BUTTONS: [
            'microphone', 'camera', 'closedcaptions', 'desktop', 'fullscreen',
            'fodeviceselection', 'hangup', 'profile', 'chat', 'recording',
            'livestreaming', 'etherpad', 'sharedvideo', 'settings', 'videoquality',
            'filmstrip', 'invite', 'feedback', 'stats', 'shortcuts',
            'tileview', 'select-background', 'help', 'mute-everyone'
          ],
          SETTINGS_SECTIONS: ['devices', 'language', 'moderator', 'profile', 'calendar'],
          SHOW_JITSI_WATERMARK: false,
          SHOW_WATERMARK_FOR_GUESTS: false,
          SHOW_BRAND_WATERMARK: false,
          BRAND_WATERMARK_LINK: '',
          SHOW_POWERED_BY: false,
          DEFAULT_BACKGROUND: '#00A8CC',
        },
        userInfo: {
          displayName: user?.first_name ? `${user.first_name} ${user.name}` : user?.name || 'Utilisateur',
        }
      };

      try {
        const api = new window.JitsiMeetExternalAPI(domain, options);
        setJitsiAPI(api);

        // Annuler le timeout si Jitsi se charge
        clearTimeout(timeout);

        // Timeout de sécurité pour l'événement de connexion
        const connectionTimeout = setTimeout(() => {
          console.warn('Jitsi connection event timeout, activating fallback');
          setIsLoading(false);
          fetchChatMessages();
          fetchParticipants();
          fetchPolls();
          fetchQAQuestions();
          startRealTimeUpdates();
        }, 3000); // 3 secondes pour que l'événement se déclenche

        // Écouter les événements
        api.addEventListeners({
          readyToClose: () => {
            onClose();
          },
          participantJoined: (participant) => {
            console.log('Participant joined:', participant);
            setTimeout(fetchParticipants, 1000);
          },
          participantLeft: (participant) => {
            console.log('Participant left:', participant);
            setTimeout(fetchParticipants, 1000);
          },
          videoConferenceJoined: () => {
            console.log('Conference joined');
            clearTimeout(connectionTimeout);
            setIsLoading(false);
            // Charger les données initiales
            fetchChatMessages();
            fetchParticipants();
            fetchPolls();
            fetchQAQuestions();
            // Démarrer les mises à jour en temps réel
            startRealTimeUpdates();
          },
          videoConferenceLeft: () => {
            console.log('Conference left');
            leaveLiveSessionBackend();
          }
        });

      } catch (jitsiError) {
        console.error('Error creating Jitsi API:', jitsiError);
        clearTimeout(timeout);
        setIsLoading(false);
        fetchChatMessages();
        fetchParticipants();
        fetchPolls();
        fetchQAQuestions();
        startRealTimeUpdates();
      }

    } catch (error) {
      console.error('Error initializing Jitsi:', error);
      setIsLoading(false);
      // Afficher l'interface de fallback même en cas d'erreur
      fetchChatMessages();
      fetchParticipants();
      fetchPolls();
      fetchQAQuestions();
      startRealTimeUpdates();
    }
  };

  const fetchChatMessages = async () => {
    try {
      const response = await axios.get(`${API}/live-sessions/${session.id}/chat`);
      setChatMessages(response.data);
    } catch (error) {
      console.error('Error fetching chat messages:', error);
    }
  };

  const fetchParticipants = async () => {
    try {
      const response = await axios.get(`${API}/live-sessions/${session.id}/participants`);
      setParticipants(response.data);
    } catch (error) {
      console.error('Error fetching participants:', error);
    }
  };

  const fetchPolls = async () => {
    try {
      const response = await axios.get(`${API}/live-sessions/${session.id}/polls`);
      setPolls(response.data);
    } catch (error) {
      console.error('Error fetching polls:', error);
    }
  };

  const fetchQAQuestions = async () => {
    try {
      const response = await axios.get(`${API}/live-sessions/${session.id}/qa`);
      setQAQuestions(response.data);
    } catch (error) {
      console.error('Error fetching Q&A questions:', error);
    }
  };

  const handlePollVote = async (pollId, optionIndex) => {
    try {
      await axios.post(`${API}/live-sessions/${session.id}/polls/${pollId}/respond`, {
        selected_option: optionIndex
      });
      fetchPolls();
    } catch (error) {
      console.error('Error voting on poll:', error);
      alert('Erreur lors du vote');
    }
  };

  const closePoll = async (pollId) => {
    try {
      await axios.put(`${API}/live-sessions/${session.id}/polls/${pollId}/close`);
      fetchPolls();
    } catch (error) {
      console.error('Error closing poll:', error);
    }
  };

  const submitQuestion = async () => {
    if (!newQuestion.trim()) return;

    try {
      await axios.post(`${API}/live-sessions/${session.id}/qa`, {
        question: newQuestion.trim()
      });
      setNewQuestion('');
      fetchQAQuestions();
    } catch (error) {
      console.error('Error submitting question:', error);
      alert('Erreur lors de l\'envoi de la question');
    }
  };

  const upvoteQuestion = async (questionId) => {
    try {
      await axios.post(`${API}/live-sessions/${session.id}/qa/${questionId}/upvote`);
      fetchQAQuestions();
    } catch (error) {
      console.error('Error upvoting question:', error);
      alert('Erreur lors du vote de la question');
    }
  };

  const answerQuestion = async (questionId) => {
    const answer = prompt('Votre réponse à cette question :');
    if (!answer?.trim()) return;

    try {
      await axios.post(`${API}/live-sessions/${session.id}/qa/${questionId}/answer`, {
        answer: answer.trim()
      });
      fetchQAQuestions();
    } catch (error) {
      console.error('Error answering question:', error);
      alert('Erreur lors de la réponse à la question');
    }
  };

  const toggleRecording = async () => {
    try {
      if (isRecording) {
        // Stop recording logic would go here
        setIsRecording(false);
      } else {
        await axios.post(`${API}/live-sessions/${session.id}/recording/start`);
        setIsRecording(true);
      }
    } catch (error) {
      console.error('Error toggling recording:', error);
      alert('Erreur lors de la gestion de l\'enregistrement');
    }
  };

  const sendChatMessage = async () => {
    if (!newChatMessage.trim()) return;

    try {
      await axios.post(`${API}/live-sessions/${session.id}/chat`, {
        message: newChatMessage.trim()
      });
      setNewChatMessage('');
      // Rafraîchir immédiatement
      fetchChatMessages();
    } catch (error) {
      console.error('Error sending chat message:', error);
      alert('Erreur lors de l\'envoi du message');
    }
  };

  const sendReaction = async (emoji) => {
    try {
      await axios.post(`${API}/live-sessions/${session.id}/reactions`, {
        emoji: emoji
      });
    } catch (error) {
      console.error('Error sending reaction:', error);
    }
  };

  if (!session) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-50">
        <div className="bg-white rounded-xl p-8 text-center">
          <div className="text-6xl mb-4">❌</div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">Session non trouvée</h3>
          <p className="text-gray-600 mb-4">La session live n'existe pas ou n'est plus disponible.</p>
          <button
            onClick={onClose}
            className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-lg transition duration-200"
          >
            Fermer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-90 z-50">
      <div className="h-full flex flex-col">
        {/* Header */}
        <div className="bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <span className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></span>
              <span className="font-semibold">EN DIRECT</span>
            </div>
            <div>
              <h2 className="text-xl font-bold">{session.title}</h2>
              <p className="text-gray-300 text-sm">{session.course_title}</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            <div className="text-sm text-gray-300">
              👥 {participants.length} participant{participants.length > 1 ? 's' : ''}
            </div>
            {user?.role === 'teacher' && (
              <button
                onClick={toggleRecording}
                className={`px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2 ${
                  isRecording 
                    ? 'bg-red-600 hover:bg-red-700 text-white' 
                    : 'bg-gray-600 hover:bg-gray-700 text-white'
                }`}
              >
                <span>{isRecording ? '⏹️' : '🔴'}</span>
                <span>{isRecording ? 'Arrêter' : 'Enregistrer'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition duration-200 flex items-center space-x-2"
            >
              <span>🚪</span>
              <span>Quitter</span>
            </button>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex">
          {/* Video Container - Amélioré avec bouton fallback */}
          <div className="flex-1 bg-black relative">
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-gray-900 to-black z-10">
                <div className="text-white text-center">
                  <div className="text-6xl mb-4 animate-bounce">📹</div>
                  <p className="text-xl mb-2">Connexion à la session...</p>
                  <div className="flex space-x-1 justify-center mb-4">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse delay-150"></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse delay-300"></div>
                  </div>
                  <p className="text-sm text-gray-300 mb-6">
                    Chargement de Jitsi Meet...
                  </p>
                  
                  {/* Bouton pour continuer sans vidéo */}
                  <button
                    onClick={() => {
                      console.log('User activated fallback mode manually');
                      setIsLoading(false);
                      fetchChatMessages();
                      fetchParticipants();
                      fetchPolls();
                      fetchQAQuestions();
                      startRealTimeUpdates();
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg transition-all duration-200 font-medium flex items-center space-x-2 mx-auto"
                  >
                    <span>💬</span>
                    <span>Continuer sans vidéo</span>
                  </button>
                  <p className="text-xs text-gray-400 mt-2">
                    Utilisez le chat, sondages et Q&A sans vidéo-conférence
                  </p>
                </div>
              </div>
            )}
            
            {!isLoading && !jitsiAPI && (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-blue-900 to-blue-700">
                <div className="text-white text-center p-8">
                  <div className="text-6xl mb-4">🎥</div>
                  <p className="text-xl mb-4">Mode Chat & Interaction</p>
                  <p className="text-sm text-blue-100 mb-4">
                    Vidéo-conférence non disponible, mais vous pouvez utiliser toutes les fonctionnalités interactives
                  </p>
                  <div className="bg-blue-800 rounded-lg p-4">
                    <p className="text-sm font-medium">Session: {session.title}</p>
                    <p className="text-xs text-blue-200">Participants connectés: {participants.length}</p>
                  </div>
                  <div className="mt-4 flex justify-center space-x-4 text-xs">
                    <div className="flex items-center space-x-1">
                      <span>💬</span>
                      <span>Chat</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <span>📊</span>
                      <span>Sondages</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <span>❓</span>
                      <span>Q&A</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <div id="jitsi-container" className="w-full h-full"></div>
          </div>

          {/* Sidebar - Plus large pour PC */}
          <div className="w-96 bg-white border-l border-gray-200 flex flex-col max-h-full">
            {/* Sidebar Header avec compteur de participants amélioré */}
            <div className="border-b border-gray-200 bg-gray-50">
              {/* Informations de session */}
              <div className="px-4 py-2 bg-blue-50 border-b border-blue-100">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                    <span className="text-xs font-medium text-blue-700">SESSION ACTIVE</span>
                  </div>
                  <div className="text-xs text-blue-600 font-semibold">
                    👥 {participants.length} connecté{participants.length > 1 ? 's' : ''}
                  </div>
                </div>
              </div>
              
              {/* Onglets */}
              <div className="flex">
                <button
                  onClick={() => { setShowChat(true); setShowPolls(false); setShowQA(false); }}
                  className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                    showChat ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  💬 Chat
                  {chatMessages.length > 0 && (
                    <span className="ml-1 bg-blue-100 text-blue-600 text-xs px-1 rounded-full">
                      {chatMessages.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => { setShowChat(false); setShowPolls(true); setShowQA(false); }}
                  className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                    showPolls ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  📊 Sondages
                  {polls.length > 0 && (
                    <span className="ml-1 bg-green-100 text-green-600 text-xs px-1 rounded-full">
                      {polls.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => { setShowChat(false); setShowPolls(false); setShowQA(true); }}
                  className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                    showQA ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  ❓ Q&A
                  {qaQuestions.length > 0 && (
                    <span className="ml-1 bg-purple-100 text-purple-600 text-xs px-1 rounded-full">
                      {qaQuestions.length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Chat Section */}
            {showChat && (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">
                      <div className="text-4xl mb-2">💬</div>
                      <p>Aucun message pour le moment</p>
                    </div>
                  ) : (
                    chatMessages.map((message) => (
                      <div key={message.id} className="bg-gray-50 rounded-lg p-3">
                        <div className="flex items-center space-x-2 mb-1">
                          <span className="font-semibold text-gray-900 text-sm">
                            {message.user_name}
                          </span>
                          <span className="text-xs text-gray-500">
                            {new Date(message.timestamp).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                        <p className="text-gray-700 text-sm">{message.message}</p>
                      </div>
                    ))
                  )}
                </div>

                {/* Chat Input */}
                <div className="border-t border-gray-200 p-4 bg-white">
                  {/* Réactions rapides */}
                  <div className="flex space-x-2 mb-3 pb-3 border-b border-gray-100">
                    <span className="text-xs text-gray-500 self-center mr-2">Réactions:</span>
                    {['👍', '👏', '❤️', '😊', '🤔', '👋'].map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => sendReaction(emoji)}
                        className="text-xl hover:bg-gray-100 rounded-lg p-2 transition-colors border border-gray-200 hover:border-gray-300"
                        title={`Réaction ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  
                  {/* Zone de saisie du message */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-gray-600">
                      💬 Envoyer un message
                    </label>
                    <div className="flex space-x-2">
                      <input
                        type="text"
                        value={newChatMessage}
                        onChange={(e) => setNewChatMessage(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && sendChatMessage()}
                        className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white shadow-sm"
                        placeholder="Tapez votre message ici..."
                        style={{ minHeight: '44px' }}
                      />
                      <button
                        onClick={sendChatMessage}
                        disabled={!newChatMessage.trim()}
                        className={`px-6 py-3 rounded-lg transition duration-200 font-medium min-w-[80px] ${
                          newChatMessage.trim() 
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm' 
                            : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        }`}
                      >
                        Envoyer
                      </button>
                    </div>
                    <p className="text-xs text-gray-500">
                      Appuyez sur Entrée ou cliquez sur "Envoyer" pour poster votre message
                    </p>
                  </div>
                </div>
              </>
            )}

            {/* Polls Section */}
            {showPolls && (
              <>
                <div className="flex-1 overflow-y-auto p-4">
                  {polls.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">
                      <div className="text-4xl mb-2">📊</div>
                      <p>Aucun sondage pour le moment</p>
                      {user?.role === 'teacher' && (
                        <button
                          onClick={() => setShowCreatePoll(true)}
                          className="mt-4 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition duration-200"
                        >
                          ➕ Créer un sondage
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {polls.map((poll) => (
                        <PollComponent
                          key={poll.id}
                          poll={poll}
                          onVote={handlePollVote}
                          userRole={user?.role}
                          onClose={closePoll}
                        />
                      ))}
                      {user?.role === 'teacher' && (
                        <button
                          onClick={() => setShowCreatePoll(true)}
                          className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg transition duration-200"
                        >
                          ➕ Nouveau sondage
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Q&A Section */}
            {showQA && (
              <>
                <div className="flex-1 overflow-y-auto p-4">
                  {qaQuestions.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">
                      <div className="text-4xl mb-2">❓</div>
                      <p>Aucune question pour le moment</p>
                      <p className="text-sm">Posez la première question !</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {qaQuestions.map((qa) => (
                        <div key={qa.id} className="bg-gray-50 rounded-lg p-4">
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-gray-900 text-sm">
                                {qa.user_name}
                              </span>
                              <span className="text-xs text-gray-500">
                                {new Date(qa.timestamp).toLocaleTimeString('fr-FR', {
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </span>
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className="text-xs text-gray-500">
                                👍 {qa.upvotes || 0}
                              </span>
                              <button
                                onClick={() => upvoteQuestion(qa.id)}
                                className="text-blue-600 hover:text-blue-800 transition-colors"
                                title="Voter pour cette question"
                              >
                                👍
                              </button>
                            </div>
                          </div>
                          <p className="text-gray-700 text-sm mb-3">{qa.question}</p>
                          {qa.answer && (
                            <div className="bg-blue-50 border-l-4 border-blue-400 p-3 rounded">
                              <div className="flex items-center space-x-2 mb-1">
                                <span className="text-xs font-medium text-blue-800">
                                  👨‍🏫 Réponse du professeur
                                </span>
                              </div>
                              <p className="text-blue-700 text-sm">{qa.answer}</p>
                            </div>
                          )}
                          {!qa.answer && user?.role === 'teacher' && (
                            <button
                              onClick={() => answerQuestion(qa.id)}
                              className="text-blue-600 hover:text-blue-800 text-sm transition-colors"
                            >
                              ↩️ Répondre
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Q&A Input */}
                <div className="border-t border-gray-200 p-4">
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={newQuestion}
                      onChange={(e) => setNewQuestion(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && submitQuestion()}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                      placeholder="Posez votre question..."
                    />
                    <button
                      onClick={submitQuestion}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition duration-200"
                    >
                      ❓
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Create Poll Modal within Live Interface */}
      {showCreatePoll && (
        <CreatePollModal
          sessionId={session.id}
          onClose={() => setShowCreatePoll(false)}
          onSuccess={() => {
            setShowCreatePoll(false);
            fetchPolls();
          }}
        />
      )}
    </div>
  );
};

// Poll Component for Live Sessions
const PollComponent = ({ poll, onVote, userRole, onClose }) => {
  const [selectedOption, setSelectedOption] = useState(null);
  const [hasVoted, setHasVoted] = useState(false);

  const handleVote = (optionIndex) => {
    if (hasVoted || poll.is_closed) return;
    setSelectedOption(optionIndex);
    setHasVoted(true);
    onVote(poll.id, optionIndex);
  };

  const totalVotes = poll.responses ? poll.responses.reduce((sum, count) => sum + count, 0) : 0;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="font-semibold text-gray-900">{poll.question}</h4>
        {userRole === 'teacher' && !poll.is_closed && (
          <button
            onClick={() => onClose(poll.id)}
            className="text-red-600 hover:text-red-800 text-sm"
          >
            ⏹️ Fermer
          </button>
        )}
      </div>

      <div className="space-y-2">
        {poll.options.map((option, index) => {
          const voteCount = poll.responses ? poll.responses[index] || 0 : 0;
          const percentage = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;

          return (
            <button
              key={index}
              onClick={() => handleVote(index)}
              disabled={hasVoted || poll.is_closed}
              className={`w-full text-left p-3 rounded-lg border transition-colors relative overflow-hidden ${
                hasVoted || poll.is_closed
                  ? selectedOption === index
                    ? 'bg-blue-100 border-blue-300'
                    : 'bg-gray-50 border-gray-200'
                  : 'hover:bg-gray-50 border-gray-200'
              }`}
            >
              {/* Vote percentage background */}
              {(hasVoted || poll.is_closed) && (
                <div
                  className="absolute inset-y-0 left-0 bg-blue-100 transition-all duration-500"
                  style={{ width: `${percentage}%` }}
                />
              )}
              
              <div className="relative flex items-center justify-between">
                <span className="text-sm font-medium">{option}</span>
                {(hasVoted || poll.is_closed) && (
                  <span className="text-xs text-gray-600">
                    {voteCount} vote{voteCount !== 1 ? 's' : ''} ({percentage}%)
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3 text-xs text-gray-500">
        {poll.is_closed ? (
          <span>🔒 Sondage fermé • {totalVotes} vote{totalVotes !== 1 ? 's' : ''} au total</span>
        ) : (
          <span>📊 {totalVotes} vote{totalVotes !== 1 ? 's' : ''} • Sondage ouvert</span>
        )}
      </div>
    </div>
  );
};

// Create Poll Modal Component
const CreatePollModal = ({ sessionId, onClose, onSuccess }) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addOption = () => {
    if (options.length < 6) {
      setOptions([...options, '']);
    }
  };

  const removeOption = (index) => {
    if (options.length > 2) {
      setOptions(options.filter((_, i) => i !== index));
    }
  };

  const updateOption = (index, value) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!question.trim()) {
      alert('Veuillez saisir une question');
      return;
    }

    const validOptions = options.filter(opt => opt.trim());
    if (validOptions.length < 2) {
      alert('Veuillez saisir au moins 2 options');
      return;
    }

    setIsSubmitting(true);
    try {
      await axios.post(`${API}/live-sessions/${sessionId}/polls`, {
        question: question.trim(),
        options: validOptions,
        poll_type: 'multiple_choice'
      });

      onSuccess();
    } catch (error) {
      console.error('Error creating poll:', error);
      alert('Erreur lors de la création du sondage');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-gray-900">📊 Créer un Sondage</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Question du sondage
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Posez votre question..."
              required
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Options de réponse
            </label>
            {options.map((option, index) => (
              <div key={index} className="flex items-center space-x-2 mb-2">
                <input
                  type="text"
                  value={option}
                  onChange={(e) => updateOption(index, e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  placeholder={`Option ${index + 1}`}
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(index)}
                    className="text-red-600 hover:text-red-800"
                  >
                    🗑️
                  </button>
                )}
              </div>
            ))}
            
            {options.length < 6 && (
              <button
                type="button"
                onClick={addOption}
                className="text-blue-600 hover:text-blue-800 text-sm flex items-center space-x-1"
              >
                <span>➕</span>
                <span>Ajouter une option</span>
              </button>
            )}
          </div>

          <div className="flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition duration-200"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-4 rounded-lg transition duration-200 disabled:opacity-50"
            >
              {isSubmitting ? '⏳ Création...' : '📊 Créer le Sondage'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default App;