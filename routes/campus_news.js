const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

// Get all campus news with filtering based on user role
router.get('/', authenticateToken, async (req, res) => {
    try {
        const userRole = req.user.role;
        const userId = req.user.id;
        
        let query = `
            SELECT 
                cn.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email
            FROM campus_news cn
            JOIN users u ON cn.created_by = u.id
            WHERE 1=1
        `;
        const params = [];
        
        // Filter logic based on user role
        if (userRole === 'student') {
            query += ` AND (cn.subject = 'General' OR cn.subject IN (
                SELECT s.name 
                FROM subject_enrollments se 
                JOIN subjects s ON se.subject_id = s.id 
                WHERE se.student_id = $${params.length + 1}
            ))`;
            params.push(userId);
        } else if (userRole === 'lecturer') {
            query += ` AND (cn.subject = 'General' OR cn.subject IN (
                SELECT s.name 
                FROM subject_assignments sa 
                JOIN subjects s ON sa.subject_id = s.id 
                WHERE sa.lecturer_id = $${params.length + 1}
            ) OR cn.created_by = $${params.length + 2})`;
            params.push(userId, userId);
        }
        
        query += ` ORDER BY cn.date DESC, cn.created_at DESC`;
        
        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Error fetching campus news:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create new campus news (Admin and Lecturers only)
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { title, summary, subject, image_url, date } = req.body;
        const created_by = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission to create news
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can create campus news' });
        }

        // Validate required fields
        if (!title || !summary || !date) {
            return res.status(400).json({ error: 'Title, summary, and date are required' });
        }

        // For lecturers, ensure they only create news for subjects they teach
        if (userRole === 'lecturer' && subject && subject !== 'General') {
            const subjectCheck = await db.query(
                `SELECT 1 FROM subject_assignments sa 
                 JOIN subjects s ON sa.subject_id = s.id 
                 WHERE sa.lecturer_id = $1 AND s.name = $2`,
                [created_by, subject]
            );
            
            if (subjectCheck.rows.length === 0) {
                return res.status(403).json({ 
                    error: 'You can only create news for subjects you teach or General news' 
                });
            }
        }

        const result = await db.query(
            `INSERT INTO campus_news (title, summary, subject, image_url, date, created_by) 
             VALUES ($1, $2, $3, $4, $5, $6) 
             RETURNING *`,
            [title, summary, subject || 'General', image_url || '', date, created_by]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error creating campus news:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;