const { Pool } = require('pg');
require('dotenv').config();

const setupDatabase = async () => {
    const pool = new Pool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        port: process.env.DB_PORT || 5432,
    });

    try {
        // Create database if it doesn't exist
        await pool.query('CREATE DATABASE medical_university_db');
        console.log('Database created successfully');
    } catch (error) {
        if (error.code !== '42P04') { // Database already exists
            console.error('Error creating database:', error);
        }
    } finally {
        await pool.end();
    }

    // Connect to the specific database
    const dbPool = new Pool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        port: process.env.DB_PORT || 5432,
    });

    try {
        // Create tables
        await dbPool.query(`
            CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

            -- Users table (for all types of users)
            CREATE TABLE IF NOT EXISTS users (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                email VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(20) CHECK (role IN ('admin', 'lecturer', 'student')) NOT NULL,
                first_name VARCHAR(100) NOT NULL,
                last_name VARCHAR(100) NOT NULL,
                phone VARCHAR(20),
                 profile_image VARCHAR(500),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            -- Programs table
            CREATE TABLE IF NOT EXISTS programs (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                name VARCHAR(255) NOT NULL,
                code VARCHAR(50) UNIQUE NOT NULL,
                duration_years INTEGER NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            -- Subjects table with year information (UPDATED VERSION)
            CREATE TABLE IF NOT EXISTS subjects (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                name VARCHAR(255) NOT NULL,
                code VARCHAR(50) UNIQUE NOT NULL,
                program_id UUID NOT NULL,
                academic_year INTEGER NOT NULL CHECK (academic_year >= 1 AND academic_year <= 6),
                semester INTEGER NOT NULL CHECK (semester >= 1 AND semester <= 2),
                credits INTEGER NOT NULL,
                description TEXT,
                FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE CASCADE
            );

            -- Program enrollments
            CREATE TABLE IF NOT EXISTS program_enrollments (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                student_id UUID NOT NULL,
                program_id UUID NOT NULL,
                enrollment_date DATE NOT NULL,
                current_year INTEGER DEFAULT 1,
                current_semester INTEGER DEFAULT 1,
                status VARCHAR(20) CHECK (status IN ('active', 'completed', 'dropped', 'suspended')) DEFAULT 'active',
                total_credits_earned INTEGER DEFAULT 0,
                cgpa DECIMAL(3,2) DEFAULT 0.00,
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE CASCADE,
                UNIQUE(student_id, program_id)
            );

            -- Subject enrollments
            CREATE TABLE IF NOT EXISTS subject_enrollments (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                student_id UUID NOT NULL,
                subject_id UUID NOT NULL,
                program_enrollment_id UUID NOT NULL,
                academic_year INTEGER NOT NULL,
                semester INTEGER NOT NULL,
                enrollment_date DATE NOT NULL,
                status VARCHAR(20) CHECK (status IN ('enrolled', 'completed', 'dropped', 'failed')) DEFAULT 'enrolled',
                grade VARCHAR(2),
                marks DECIMAL(5,2),
                credits_earned INTEGER DEFAULT 0,
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
                FOREIGN KEY (program_enrollment_id) REFERENCES program_enrollments(id) ON DELETE CASCADE,
                UNIQUE(student_id, subject_id, academic_year, semester)
            );

            -- Event Attendance table
CREATE TABLE IF NOT EXISTS event_attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL,
    student_id UUID NOT NULL,
    marked_by UUID NOT NULL, -- Lecturer/Admin who marked attendance
    status VARCHAR(20) CHECK (status IN ('present', 'absent')) DEFAULT 'absent',
    marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE (event_id, student_id) -- One attendance record per student per event
);

CREATE TABLE event_certificates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL,
    student_id UUID NOT NULL,
    generated_by UUID NOT NULL,
    certificate_url TEXT,
    certificate_path TEXT,
    status VARCHAR(20) CHECK (status IN ('generated', 'viewed')) DEFAULT 'generated',
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    viewed_at TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(event_id, student_id)
);

CREATE TABLE IF NOT EXISTS certificate_email_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    certificate_id UUID NOT NULL,
    student_email VARCHAR(255) NOT NULL,
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) CHECK (status IN ('sent', 'failed')) DEFAULT 'sent',
    error_message TEXT,
    FOREIGN KEY (certificate_id) REFERENCES event_certificates(id) ON DELETE CASCADE
);

            -- Subject assignments (professors to subjects)
            CREATE TABLE IF NOT EXISTS subject_assignments (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                lecturer_id UUID NOT NULL,
                subject_id UUID NOT NULL,
                assigned_date DATE NOT NULL,
                FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
            );

            -- Lectures table
            CREATE TABLE IF NOT EXISTS lectures (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                subject_id UUID NOT NULL,
                lecturer_id UUID NOT NULL,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                scheduled_date DATE NOT NULL,
                start_time TIME NOT NULL,
                end_time TIME NOT NULL,
                room VARCHAR(100),
                status VARCHAR(20) CHECK (status IN ('scheduled', 'ongoing', 'completed', 'cancelled')) DEFAULT 'scheduled',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
                FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE CASCADE
            );

            -- Attendance table
            CREATE TABLE IF NOT EXISTS attendance (
                id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
                lecture_id UUID NOT NULL,
                student_id UUID NOT NULL,
                status VARCHAR(20) CHECK (status IN ('present', 'absent', 'late', 'excused')) NOT NULL,
                marked_by UUID NOT NULL,
                marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                notes TEXT,
                FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE,
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE (lecture_id, student_id)
            );

             CREATE TABLE IF NOT EXISTS announcements (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        title VARCHAR(500) NOT NULL,
        type VARCHAR(50) NOT NULL CHECK (type IN ('exam', 'holiday', 'info', 'seminar', 'event', 'warning', 'lecture')),
        subject VARCHAR(255),
        image_url TEXT,
        date DATE NOT NULL,
        created_by UUID NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    );

    -- Campus News table
CREATE TABLE IF NOT EXISTS campus_news (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(500) NOT NULL,
    summary TEXT NOT NULL,
    subject VARCHAR(255),
    image_url TEXT,
    date DATE NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- Events table
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(500) NOT NULL,
    description TEXT,
    location VARCHAR(255) NOT NULL,
    image_url TEXT,
    date DATE NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS event_registrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL,
    user_id UUID NOT NULL,
    registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) CHECK (status IN ('registered', 'cancelled')) DEFAULT 'registered',
    
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(event_id, user_id) -- Prevent duplicate registrations
);

-- Student profiles table for additional student-specific information
CREATE TABLE IF NOT EXISTS student_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL UNIQUE,
    roll_no VARCHAR(50) UNIQUE,
    admission_year INTEGER NOT NULL CHECK (admission_year >= 2000 AND admission_year <= 2030),
    category VARCHAR(50) CHECK (category IN ('General', 'OBC', 'SC', 'ST', 'EWS', 'Merit', 'Management', 'Other')),
    date_of_birth DATE,
    guardian_name VARCHAR(255),
    guardian_mobile VARCHAR(20),
    address TEXT,
    emergency_contact VARCHAR(20),
    blood_group VARCHAR(5) CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
        `);

        console.log('All tables created successfully!');

        // Create indexes for better performance
        await dbPool.query(`
            CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
            CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
            CREATE INDEX IF NOT EXISTS idx_subjects_program_id ON subjects(program_id);
            CREATE INDEX IF NOT EXISTS idx_subjects_academic_year ON subjects(academic_year);
            CREATE INDEX IF NOT EXISTS idx_subjects_semester ON subjects(semester);
            CREATE INDEX IF NOT EXISTS idx_lectures_subject_id ON lectures(subject_id);
            CREATE INDEX IF NOT EXISTS idx_lectures_lecturer_id ON lectures(lecturer_id);
            CREATE INDEX IF NOT EXISTS idx_lectures_scheduled_date ON lectures(scheduled_date);
            CREATE INDEX IF NOT EXISTS idx_attendance_lecture_id ON attendance(lecture_id);
            CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON attendance(student_id);
            CREATE INDEX IF NOT EXISTS idx_program_enrollments_student_id ON program_enrollments(student_id);
            CREATE INDEX IF NOT EXISTS idx_subject_enrollments_student_id ON subject_enrollments(student_id);
             CREATE INDEX IF NOT EXISTS idx_announcements_date ON announcements(date DESC);
    CREATE INDEX IF NOT EXISTS idx_announcements_subject ON announcements(subject);
    CREATE INDEX IF NOT EXISTS idx_announcements_created_by ON announcements(created_by);
    -- Indexes for campus_news
CREATE INDEX IF NOT EXISTS idx_campus_news_date ON campus_news(date DESC);
CREATE INDEX IF NOT EXISTS idx_campus_news_subject ON campus_news(subject);
CREATE INDEX IF NOT EXISTS idx_campus_news_created_by ON campus_news(created_by);
-- Indexes for events
CREATE INDEX IF NOT EXISTS idx_events_date ON events(date DESC);
CREATE INDEX IF NOT EXISTS idx_events_location ON events(location);
CREATE INDEX IF NOT EXISTS idx_events_created_by ON events(created_by);
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id ON event_registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_event_registrations_user_id ON event_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_event_registrations_status ON event_registrations(status);
CREATE INDEX IF NOT EXISTS idx_event_attendance_event_id ON event_attendance(event_id);
CREATE INDEX IF NOT EXISTS idx_event_attendance_student_id ON event_attendance(student_id);
CREATE INDEX IF NOT EXISTS idx_event_attendance_marked_by ON event_attendance(marked_by);
CREATE INDEX IF NOT EXISTS idx_event_certificates_event_id ON event_certificates(event_id);
CREATE INDEX IF NOT EXISTS idx_event_certificates_student_id ON event_certificates(student_id);
CREATE INDEX IF NOT EXISTS idx_event_certificates_status ON event_certificates(status);   
`);

        console.log('Indexes created successfully!');

    } catch (error) {
        console.error('Error setting up database:', error);
    } finally {
        await dbPool.end();
    }
};

// Run setup if this file is executed directly
if (require.main === module) {
    setupDatabase();
}

module.exports = setupDatabase;