const express        = require('express');
const router         = express.Router();
const authController = require('../controllers/authController');
const requireSession = require('../src/middleware/authMiddleware');

// Consulta los perfiles 
router.get ('/auth/profiles', authController.listProfiles);
// Registra un usuario
router.post('/auth/register', authController.register);
// Inicia sesion 
router.post('/auth/login',    authController.login);
// Devuelve la sesion activa
router.get ('/auth/session',  authController.getSession);
// Cierra la sesion actual
router.post('/auth/logout',   authController.logout);
// Renueva el access token con el refresh token
router.post('/auth/refresh',  authController.refreshToken);
// Ruta privada de prueba de sesion
router.get('/protected', requireSession, authController.protectedRoute);

module.exports = router;
