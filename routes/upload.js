const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const multer = require('multer');
const pool = require('../config/database'); // ADD THIS

// Import your auth middleware
const { authenticateToken } = require('../middleware/auth');

// POST /api/upload/image - Upload image (for campus news)
router.post(
  '/image',
  upload.single('image'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'No image uploaded' });
    }
    const fullUrl = `${req.protocol}://${req.get('host')}/images/campus-news/${req.file.filename}`;

    res.status(200).json({
      message: 'Uploaded successfully',
      filePath: fullUrl,
    });
  }
);

// POST /api/upload/profile-image - Upload profile image
router.post(
  '/profile-image',
  authenticateToken, // ADD AUTHENTICATION
  upload.single('image'), // Same field name 'image'
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No image uploaded' });
      }

      const imageUrl = `/images/profiles/${req.file.filename}`;
      const fullUrl = `${req.protocol}://${req.get('host')}${imageUrl}`;

      // Update user record in database
      await pool.query(
        'UPDATE users SET profile_image = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [imageUrl, req.user.id]
      );

      res.status(200).json({
        message: 'Profile image uploaded successfully',
        filePath: fullUrl,
        imageUrl: imageUrl // Also return relative path
      });
    } catch (error) {
      console.error('Profile image upload error:', error);
      res.status(500).json({ message: 'Server error uploading profile image' });
    }
  }
);

// Error handling middleware for multer
router.use((error, req, res, next) => {
  console.log('🔄 Multer error handler triggered');
  
  if (error instanceof multer.MulterError) {
    console.log('📁 Multer error:', error.code);
    
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File too large. Maximum size is 5MB.'
      });
    }
    
    // Handle other multer errors
    return res.status(400).json({
      success: false,
      message: `Upload error: ${error.message}`
    });
  }
  
  if (error) {
    console.log('❌ General error:', error.message);
    return res.status(400).json({
      success: false,
      message: error.message
    });
  }
  
  next();
});

module.exports = router;