const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');

exports.getAllUsers = async (req, res) => {
    try {
        const { role } = req.query;
        
        let query = 'SELECT id, email, role, first_name, last_name, phone,profile_image, created_at FROM users';
        let params = [];
        
        if (role) {
            query += ' WHERE role = $1';
            params.push(role);
        }
        
        query += ' ORDER BY created_at DESC';
        
        const result = await pool.query(query, params);
        
        res.json({ 
            message: 'Users retrieved successfully',
            count: result.rows.length,
            users: result.rows
        });
    } catch (error) {
        console.error('Get all users error:', error);
        res.status(500).json({ error: 'Server error fetching users' });
    }
};

exports.getUserById = async (req, res) => {
    try {
        // Users can only access their own data unless they're admin
        if (req.user.role !== 'admin' && req.user.id !== req.params.id) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const result = await pool.query(
            'SELECT id, email, role, first_name, last_name, phone, profile_image,created_at FROM users WHERE id = $1',
            [req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({ 
            message: 'User retrieved successfully',
            user: result.rows[0]
        });
    } catch (error) {
        console.error('Get user by ID error:', error);
        res.status(500).json({ error: 'Server error fetching user' });
    }
};

exports.createUser = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { email, password, role, first_name, last_name, phone,profile_image } = req.body;

        // Check if user exists
        const userExists = await pool.query(
            'SELECT id FROM users WHERE email = $1',
            [email]
        );

        if (userExists.rows.length > 0) {
            return res.status(400).json({ error: 'User already exists with this email' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        // Create user
        const result = await pool.query(
            `INSERT INTO users (email, password, role, first_name, last_name, phone,profile_image) 
             VALUES ($1, $2, $3, $4, $5, $6, $7) 
             RETURNING id, email, role, first_name, last_name, phone,profile_image, created_at`,
            [email, hashedPassword, role, first_name, last_name, phone,profile_image]
        );

        res.status(201).json({
            message: 'User created successfully',
            user: result.rows[0]
        });
    } catch (error) {
        console.error('Create user error:', error);
        res.status(500).json({ error: 'Server error creating user' });
    }
};

exports.updateUser = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        // Users can only update their own data unless they're admin
        if (req.user.role !== 'admin' && req.user.id !== req.params.id) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const { first_name, last_name, phone, email } = req.body;
        
        let query = 'UPDATE users SET ';
        let params = [];
        let updates = [];

        if (first_name) {
            updates.push(`first_name = $${updates.length + 1}`);
            params.push(first_name);
        }
        if (last_name) {
            updates.push(`last_name = $${updates.length + 1}`);
            params.push(last_name);
        }
        if (phone) {
            updates.push(`phone = $${updates.length + 1}`);
            params.push(phone);
        }
        if (email) {
            updates.push(`email = $${updates.length + 1}`);
            params.push(email);
        }

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        updates.push(`updated_at = CURRENT_TIMESTAMP`);
        query += updates.join(', ') + ` WHERE id = $${params.length + 1} RETURNING id, email, role, first_name, last_name, phone,profile_image, created_at`;
        params.push(req.params.id);

        const result = await pool.query(query, params);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            message: 'User updated successfully',
            user: result.rows[0]
        });
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: 'Server error updating user' });
    }
};

exports.deleteUser = async (req, res) => {
    try {
        const result = await pool.query(
            'DELETE FROM users WHERE id = $1 RETURNING id',
            [req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            message: 'User deleted successfully'
        });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Server error deleting user' });
    }
};

// ADD THIS MISSING FUNCTION
exports.getUsersByRole = async (req, res) => {
    try {
        const { role } = req.params;
        
        if (!['admin', 'lecturer', 'student'].includes(role)) {
            return res.status(400).json({ error: 'Invalid role' });
        }

        const result = await pool.query(
            'SELECT id, email, role, first_name, last_name, phone,profile_image, created_at FROM users WHERE role = $1 ORDER BY created_at DESC',
            [role]
        );
        
        res.json({
            message: `Users with role ${role} retrieved successfully`,
            count: result.rows.length,
            users: result.rows
        });
    } catch (error) {
        console.error('Get users by role error:', error);
        res.status(500).json({ error: 'Server error fetching users by role' });
    }
};

exports.getAllLecturers = async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, first_name, last_name, email, role,profile_image FROM users WHERE role = $1 ORDER BY first_name, last_name',
            ['lecturer']
        );

        res.json({
            message: 'Lecturers retrieved successfully',
            lecturers: result.rows
        });
    } catch (error) {
        console.error('Get all lecturers error:', error);
        res.status(500).json({ error: 'Server error fetching lecturers' });
    }
};

// ADD THESE STUDENT ACADEMIC FUNCTIONS
exports.getStudentAcademicProfile = async (req, res) => {
    try {
        const studentId = req.params.id;
        
        // Users can only access their own data unless they're admin
        if (req.user.role !== 'admin' && req.user.id !== studentId) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Get academic profile with program info
        const academicProfile = await pool.query(`
            SELECT 
                u.id, u.first_name, u.last_name, u.email, u.phone,u.profile_image,
                p.name as program_name, p.code as program_code, p.duration_years,
                pe.current_year, pe.current_semester, pe.status as enrollment_status,
                pe.total_credits_earned, pe.cgpa, pe.enrollment_date,
                p.id as program_id
            FROM users u
            JOIN program_enrollments pe ON u.id = pe.student_id
            JOIN programs p ON pe.program_id = p.id
            WHERE u.id = $1 AND pe.status = 'active'
            LIMIT 1
        `, [studentId]);

        if (academicProfile.rows.length === 0) {
            return res.status(404).json({ error: 'Student academic profile not found' });
        }

        const profile = academicProfile.rows[0];
        const currentYear = profile.current_year;
        const currentSemester = profile.current_semester;
        const programId = profile.program_id;

        // SIMPLIFIED APPROACH: Get subjects for current program, year, and semester
        const currentSubjects = await pool.query(`
            SELECT 
                s.id, s.name, s.code, s.credits,
                CONCAT(u.first_name, ' ', u.last_name) as lecturer_name
            FROM subjects s
            LEFT JOIN subject_assignments sa ON s.id = sa.subject_id
            LEFT JOIN users u ON sa.lecturer_id = u.id
            WHERE s.program_id = $1 
            AND s.academic_year = $2
            AND s.semester = $3
        `, [programId, currentYear, currentSemester]);

        res.json({
            student: {
                id: profile.id,
                first_name: profile.first_name,
                last_name: profile.last_name,
                email: profile.email,
                phone: profile.phone
            },
            academic_profile: {
                program: {
                    id: programId,
                    name: profile.program_name,
                    code: profile.program_code,
                    duration_years: profile.duration_years
                },
                current_year: currentYear,
                current_semester: currentSemester,
                enrollment_status: profile.enrollment_status,
                total_credits_earned: profile.total_credits_earned,
                cgpa: profile.cgpa,
                enrollment_date: profile.enrollment_date
            },
            current_subjects: currentSubjects.rows
        });

    } catch (error) {
        console.error('Get student academic profile error:', error);
        res.status(500).json({ error: 'Server error fetching academic profile: ' + error.message });
    }
};

exports.getStudentsByProgram = async (req, res) => {
    try {
        const { program_id } = req.params;
        const { year, semester } = req.query; // Add query parameters for filtering

        console.log('Fetching students for program:', program_id);
        console.log('Year filter:', year);
        console.log('Semester filter:', semester);

        let query = `
            SELECT 
                u.id, u.first_name, u.last_name, u.email, u.phone,u.profile_image,
                pe.current_year, pe.current_semester, pe.enrollment_date,
                pe.status as enrollment_status,
                pe.total_credits_earned, pe.cgpa
            FROM users u
            JOIN program_enrollments pe ON u.id = pe.student_id
            WHERE pe.program_id = $1 AND u.role = 'student'
        `;
        
        let params = [program_id];
        let paramCount = 1;

        // Add year filter if provided
        if (year && !isNaN(year)) {
            paramCount++;
            query += ` AND pe.current_year = $${paramCount}`;
            params.push(parseInt(year));
        }

        // Add semester filter if provided
        if (semester && !isNaN(semester)) {
            paramCount++;
            query += ` AND pe.current_semester = $${paramCount}`;
            params.push(parseInt(semester));
        }

        query += ' ORDER BY u.first_name, u.last_name';

        console.log('Final query:', query);
        console.log('Query params:', params);

        const result = await pool.query(query, params);

        res.json({
            message: 'Students in program retrieved successfully',
            count: result.rows.length,
            students: result.rows
        });
    } catch (error) {
        console.error('Get students by program error:', error);
        res.status(500).json({ error: 'Server error fetching students by program' });
    }
};

exports.getStudentsByProgramAndYear = async (req, res) => {
    try {
        const { program_id, year } = req.params;
        const { semester } = req.query; // Optional semester filter

        console.log('Fetching students for program:', program_id, 'year:', year);

        let query = `
            SELECT 
                u.id, u.first_name, u.last_name, u.email, u.phone,u.profile_image,
                pe.current_year, pe.current_semester, pe.enrollment_date,
                pe.status as enrollment_status,
                pe.total_credits_earned, pe.cgpa
            FROM users u
            JOIN program_enrollments pe ON u.id = pe.student_id
            WHERE pe.program_id = $1 AND pe.current_year = $2 AND u.role = 'student'
        `;
        
        let params = [program_id, parseInt(year)];
        let paramCount = 2;

        // Add semester filter if provided
        if (semester && !isNaN(semester)) {
            paramCount++;
            query += ` AND pe.current_semester = $${paramCount}`;
            params.push(parseInt(semester));
        }

        query += ' ORDER BY u.first_name, u.last_name';

        console.log('Final query:', query);
        console.log('Query params:', params);

        const result = await pool.query(query, params);

        res.json({
            message: `Students in program year ${year} retrieved successfully`,
            count: result.rows.length,
            students: result.rows
        });
    } catch (error) {
        console.error('Get students by program and year error:', error);
        res.status(500).json({ error: 'Server error fetching students by program and year' });
    }
};

exports.getSubjectAssignments = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                sa.*,
                u.first_name || ' ' || u.last_name as lecturer_name,
                s.name as subject_name,
                p.name as program_name
            FROM subject_assignments sa
            JOIN users u ON sa.lecturer_id = u.id
            JOIN subjects s ON sa.subject_id = s.id
            JOIN programs p ON s.program_id = p.id
            ORDER BY sa.assigned_date DESC
        `);

        res.json({
            message: 'Subject assignments retrieved successfully',
            assignments: result.rows
        });
    } catch (error) {
        console.error('Get subject assignments error:', error);
        res.status(500).json({ error: 'Server error fetching subject assignments' });
    }
};

exports.removeSubjectAssignment = async (req, res) => {
    try {
        const result = await pool.query(
            'DELETE FROM subject_assignments WHERE id = $1 RETURNING id',
            [req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Subject assignment not found' });
        }

        res.json({
            message: 'Subject assignment removed successfully'
        });
    } catch (error) {
        console.error('Remove subject assignment error:', error);
        res.status(500).json({ error: 'Server error removing subject assignment' });
    }
};