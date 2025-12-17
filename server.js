const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/images', express.static(path.join(__dirname, 'public/images')));


// Import routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const programRoutes = require('./routes/programs');
const subjectRoutes = require('./routes/subjects');
const lectureRoutes = require('./routes/lectures');
const attendanceRoutes = require('./routes/attendance');
const enrollmentRoutes = require('./routes/enrollment');
const announcementsRoutes = require('./routes/announcements');
const campusNewsRoutes = require('./routes/campus_news');
const eventRoutes = require('./routes/events');
const studentProfileRoutes = require('./routes/studentProfiles');
const certificatesRoutes = require('./routes/certificates');






// Use routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/programs', programRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/lectures', lectureRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/announcements', announcementsRoutes);
app.use('/api/news', campusNewsRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/student-profiles', studentProfileRoutes);
app.use('/api/certificates', certificatesRoutes);

app.use('/api/upload', require('./routes/upload'));






// Health check route
app.get('/api/health', (req, res) => {
    res.json({ 
        message: 'Dubai Medical University API is running!',
        timestamp: new Date().toISOString(),
        availableRoutes: [
            '/api/auth',
            '/api/users', 
            '/api/programs',
            '/api/subjects',
            '/api/lectures',
            '/api/attendance'
        ]
    });
});

// Root route
app.get('/', (req, res) => {
    res.json({ 
        message: 'Welcome to Dubai Medical University API',
        status: 'Server is running successfully',
        version: '1.0.0'
    });
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0'; // Listen on all interfaces


app.listen(PORT, () => {
    console.log(`✅ Server is running on port ${PORT}`);
    console.log(`🔗 Home: http://localhost:${PORT}/`);
    console.log(`🏥 Health: http://localhost:${PORT}/api/health`);
    console.log(`🔐 Auth: http://localhost:${PORT}/api/auth`);
    console.log(`👥 Users: http://localhost:${PORT}/api/users`);
});