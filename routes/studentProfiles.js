const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// Validation function for student profile data
const validateStudentProfile = (profileData) => {
    const allowedCategories = ['General', 'OBC', 'SC', 'ST', 'EWS', 'Merit', 'Management', 'Other'];
    const allowedBloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    
    const errors = [];

    if (profileData.roll_no && profileData.roll_no.length > 50) {
        errors.push('Roll number must be less than 50 characters');
    }

    if (profileData.category && !allowedCategories.includes(profileData.category)) {
        errors.push(`Category must be one of: ${allowedCategories.join(', ')}`);
    }

    if (profileData.blood_group && !allowedBloodGroups.includes(profileData.blood_group)) {
        errors.push(`Blood group must be one of: ${allowedBloodGroups.join(', ')}`);
    }

    if (profileData.admission_year) {
        const currentYear = new Date().getFullYear();
        if (profileData.admission_year < 2000 || profileData.admission_year > currentYear + 1) {
            errors.push(`Admission year must be between 2000 and ${currentYear + 1}`);
        }
    }

    return errors;
};

// Get student profile (for the logged-in student)
router.get('/my-profile', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const userRole = req.user.role;

        // Only students can access their own profile
        if (userRole !== 'student') {
            return res.status(403).json({ error: 'Only students can access student profiles' });
        }

        const query = `
            SELECT 
                sp.*,
                u.first_name,
                u.last_name,
                u.email,
                u.phone,
                u.profile_image,
                u.created_at as user_created_at
            FROM student_profiles sp
            JOIN users u ON sp.user_id = u.id
            WHERE sp.user_id = $1
        `;

        const result = await db.query(query, [userId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Student profile not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error fetching student profile:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get student profile by user ID (for admins/lecturers)
router.get('/:userId', authenticateToken, authorizeRoles('admin', 'lecturer'), async (req, res) => {
    try {
        const { userId } = req.params;

        const query = `
            SELECT 
                sp.*,
                u.first_name,
                u.last_name,
                u.email,
                u.phone,
                u.profile_image,
                u.created_at as user_created_at
            FROM student_profiles sp
            JOIN users u ON sp.user_id = u.id
            WHERE sp.user_id = $1
        `;

        const result = await db.query(query, [userId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Student profile not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error fetching student profile:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get student profile by roll number (for admins/lecturers)
router.get('/rollno/:rollNo', authenticateToken, authorizeRoles('admin', 'lecturer'), async (req, res) => {
    try {
        const { rollNo } = req.params;

        const query = `
            SELECT 
                sp.*,
                u.first_name,
                u.last_name,
                u.email,
                u.phone,
                u.profile_image,
                u.created_at as user_created_at
            FROM student_profiles sp
            JOIN users u ON sp.user_id = u.id
            WHERE sp.roll_no = $1
        `;

        const result = await db.query(query, [rollNo]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Student with this roll number not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error fetching student by roll number:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create or update student profile
router.post('/', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const userRole = req.user.role;
        const {
            roll_no,
            admission_year,
            category,
            date_of_birth,
            guardian_name,
            guardian_mobile,
            address,
            emergency_contact,
            blood_group
        } = req.body;

        // Only students can create/update their own profile
        if (userRole !== 'student') {
            return res.status(403).json({ error: 'Only students can create/update student profiles' });
        }

        // Validate required fields
        if (!admission_year || !category) {
            return res.status(400).json({ error: 'Admission year and category are required' });
        }

        // Validate all fields
        const validationErrors = validateStudentProfile(req.body);
        if (validationErrors.length > 0) {
            return res.status(400).json({ 
                error: 'Validation failed',
                details: validationErrors
            });
        }

        // Check if roll_no already exists (if provided)
        if (roll_no) {
            const existingRollNo = await db.query(
                'SELECT id FROM student_profiles WHERE roll_no = $1 AND user_id != $2',
                [roll_no, userId]
            );
            
            if (existingRollNo.rows.length > 0) {
                return res.status(400).json({ error: 'Roll number already exists' });
            }
        }

        // Check if profile already exists
        const existingProfile = await db.query(
            'SELECT id FROM student_profiles WHERE user_id = $1',
            [userId]
        );

        let result;
        if (existingProfile.rows.length > 0) {
            // Update existing profile
            result = await db.query(
                `UPDATE student_profiles 
                 SET roll_no = $1, admission_year = $2, category = $3, date_of_birth = $4, 
                     guardian_name = $5, guardian_mobile = $6, address = $7,
                     emergency_contact = $8, blood_group = $9, updated_at = CURRENT_TIMESTAMP
                 WHERE user_id = $10 
                 RETURNING *`,
                [
                    roll_no,
                    admission_year,
                    category,
                    date_of_birth,
                    guardian_name,
                    guardian_mobile,
                    address,
                    emergency_contact,
                    blood_group,
                    userId
                ]
            );
        } else {
            // Create new profile
            result = await db.query(
                `INSERT INTO student_profiles 
                 (user_id, roll_no, admission_year, category, date_of_birth, guardian_name, 
                  guardian_mobile, address, emergency_contact, blood_group) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) 
                 RETURNING *`,
                [
                    userId,
                    roll_no,
                    admission_year,
                    category,
                    date_of_birth,
                    guardian_name,
                    guardian_mobile,
                    address,
                    emergency_contact,
                    blood_group
                ]
            );
        }

        res.status(200).json({
            message: existingProfile.rows.length > 0 ? 'Profile updated successfully' : 'Profile created successfully',
            profile: result.rows[0]
        });
    } catch (error) {
        console.error('Error creating/updating student profile:', error);
        
        // Handle specific constraint violations
        if (error.code === '23505') { // Unique constraint violation
            return res.status(400).json({ 
                error: 'Roll number already exists. Please use a different roll number.'
            });
        }
        if (error.code === '23514') { // Check constraint violation
            return res.status(400).json({ 
                error: 'Data validation failed',
                details: 'Please check that category and blood group values are valid'
            });
        }
        
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get all students with their profiles (for admins)
router.get('/', authenticateToken, authorizeRoles('admin', 'lecturer'), async (req, res) => {
    try {
        const { page = 1, limit = 10, search = '' } = req.query;
        const offset = (page - 1) * limit;

        let query = `
            SELECT 
                u.id as user_id,
                u.first_name,
                u.last_name,
                u.email,
                u.phone,
                u.profile_image,
                u.created_at,
                sp.roll_no,
                sp.admission_year,
                sp.category,
                sp.date_of_birth,
                sp.guardian_name,
                sp.guardian_mobile,
                sp.blood_group
            FROM users u
            LEFT JOIN student_profiles sp ON u.id = sp.user_id
            WHERE u.role = 'student'
        `;
        
        const params = [];
        let paramCount = 0;

        if (search) {
            query += ` AND (u.first_name ILIKE $${++paramCount} OR u.last_name ILIKE $${paramCount} OR u.email ILIKE $${paramCount} OR sp.roll_no ILIKE $${paramCount})`;
            params.push(`%${search}%`);
        }

        query += ` ORDER BY u.created_at DESC LIMIT $${++paramCount} OFFSET $${++paramCount}`;
        params.push(limit, offset);

        const result = await db.query(query, params);

        // Get total count for pagination
        let countQuery = `SELECT COUNT(*) FROM users u WHERE u.role = 'student'`;
        const countParams = [];

        if (search) {
            countQuery += ` AND (u.first_name ILIKE $1 OR u.last_name ILIKE $1 OR u.email ILIKE $1)`;
            countParams.push(`%${search}%`);
        }

        const countResult = await db.query(countQuery, countParams);
        const total = parseInt(countResult.rows[0].count);

        res.json({
            students: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Error fetching students:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update student profile (admin can update any student profile)
router.put('/:userId', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        const { userId } = req.params;
        const {
            roll_no,
            admission_year,
            category,
            date_of_birth,
            guardian_name,
            guardian_mobile,
            address,
            emergency_contact,
            blood_group
        } = req.body;

        // Check if user exists and is a student
        const userCheck = await db.query(
            'SELECT id FROM users WHERE id = $1 AND role = $2',
            [userId, 'student']
        );

        if (userCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Student not found' });
        }

        // Validate all fields
        const validationErrors = validateStudentProfile(req.body);
        if (validationErrors.length > 0) {
            return res.status(400).json({ 
                error: 'Validation failed',
                details: validationErrors
            });
        }

        // Check if roll_no already exists (if provided)
        if (roll_no) {
            const existingRollNo = await db.query(
                'SELECT id FROM student_profiles WHERE roll_no = $1 AND user_id != $2',
                [roll_no, userId]
            );
            
            if (existingRollNo.rows.length > 0) {
                return res.status(400).json({ error: 'Roll number already exists' });
            }
        }

        // Check if profile exists
        const existingProfile = await db.query(
            'SELECT id FROM student_profiles WHERE user_id = $1',
            [userId]
        );

        let result;
        if (existingProfile.rows.length > 0) {
            // Update existing profile
            result = await db.query(
                `UPDATE student_profiles 
                 SET roll_no = $1, admission_year = $2, category = $3, date_of_birth = $4, 
                     guardian_name = $5, guardian_mobile = $6, address = $7,
                     emergency_contact = $8, blood_group = $9, updated_at = CURRENT_TIMESTAMP
                 WHERE user_id = $10 
                 RETURNING *`,
                [
                    roll_no,
                    admission_year,
                    category,
                    date_of_birth,
                    guardian_name,
                    guardian_mobile,
                    address,
                    emergency_contact,
                    blood_group,
                    userId
                ]
            );
        } else {
            // Create new profile
            result = await db.query(
                `INSERT INTO student_profiles 
                 (user_id, roll_no, admission_year, category, date_of_birth, guardian_name, 
                  guardian_mobile, address, emergency_contact, blood_group) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) 
                 RETURNING *`,
                [
                    userId,
                    roll_no,
                    admission_year,
                    category,
                    date_of_birth,
                    guardian_name,
                    guardian_mobile,
                    address,
                    emergency_contact,
                    blood_group
                ]
            );
        }

        res.json({
            message: 'Student profile updated successfully',
            profile: result.rows[0]
        });
    } catch (error) {
        console.error('Error updating student profile:', error);
        
        // Handle specific constraint violations
        if (error.code === '23505') { // Unique constraint violation
            return res.status(400).json({ 
                error: 'Roll number already exists. Please use a different roll number.'
            });
        }
        
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete student profile (admin only)
router.delete('/:userId', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        const { userId } = req.params;

        // Check if profile exists
        const existingProfile = await db.query(
            'SELECT id FROM student_profiles WHERE user_id = $1',
            [userId]
        );

        if (existingProfile.rows.length === 0) {
            return res.status(404).json({ error: 'Student profile not found' });
        }

        await db.query('DELETE FROM student_profiles WHERE user_id = $1', [userId]);

        res.json({ message: 'Student profile deleted successfully' });
    } catch (error) {
        console.error('Error deleting student profile:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get student profile statistics (admin only)
router.get('/admin/statistics', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        // Total students count
        const totalStudents = await db.query(
            'SELECT COUNT(*) FROM users WHERE role = $1',
            ['student']
        );

        // Students with profiles count
        const studentsWithProfiles = await db.query(
            'SELECT COUNT(*) FROM student_profiles'
        );

        // Category distribution
        const categoryStats = await db.query(`
            SELECT category, COUNT(*) as count 
            FROM student_profiles 
            WHERE category IS NOT NULL 
            GROUP BY category
        `);

        // Admission year distribution
        const admissionYearStats = await db.query(`
            SELECT admission_year, COUNT(*) as count 
            FROM student_profiles 
            WHERE admission_year IS NOT NULL 
            GROUP BY admission_year 
            ORDER BY admission_year DESC
        `);

        // Blood group distribution
        const bloodGroupStats = await db.query(`
            SELECT blood_group, COUNT(*) as count 
            FROM student_profiles 
            WHERE blood_group IS NOT NULL 
            GROUP BY blood_group
        `);

        res.json({
            statistics: {
                totalStudents: parseInt(totalStudents.rows[0].count),
                studentsWithProfiles: parseInt(studentsWithProfiles.rows[0].count),
                categoryDistribution: categoryStats.rows,
                admissionYearDistribution: admissionYearStats.rows,
                bloodGroupDistribution: bloodGroupStats.rows
            }
        });
    } catch (error) {
        console.error('Error fetching student statistics:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;