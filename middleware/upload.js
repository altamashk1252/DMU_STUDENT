const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure storage for different types
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    let uploadPath = '';
    
    // Determine upload directory based on route or field name
    if (req.originalUrl.includes('/profile-image')) {
      uploadPath = path.join(__dirname, '../public/images/profiles');
    } else {
      // Default to campus-news for existing routes
      uploadPath = path.join(__dirname, '../public/images/campus-news');
    }
    
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    
    console.log(`Uploading to: ${uploadPath}`);
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    // Generate unique filename based on type
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const fileExtension = path.extname(file.originalname);
    
    let filename = '';
    if (req.originalUrl.includes('/profile-image')) {
      filename = 'profile-' + uniqueSuffix + fileExtension;
    } else {
      filename = 'news-' + uniqueSuffix + fileExtension;
    }
    
    cb(null, filename);
  }
});

const fileFilter = (req, file, cb) => {
  console.log("Uploaded file mimetype:", file.mimetype);

  // Check if file is an image
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed!'), false);
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: fileFilter
});

module.exports = upload;