const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// Get all announcements with filtering based on user role
router.get('/', authenticateToken, async (req, res) => {
    try {
        const userRole = req.user.role;
        const userId = req.user.id;
        
        let query = `
            SELECT 
                a.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email
            FROM announcements a
            JOIN users u ON a.created_by = u.id
            WHERE 1=1
        `;
        const params = [];
        
        // Filter logic based on user role
        if (userRole === 'student') {
            // Students see only general announcements and announcements for their subjects
            query += ` AND (a.subject = 'General' OR a.subject IN (
                SELECT s.name 
                FROM subject_enrollments se 
                JOIN subjects s ON se.subject_id = s.id 
                WHERE se.student_id = $${params.length + 1}
            ))`;
            params.push(userId);
        } else if (userRole === 'lecturer') {
            // Lecturers see general announcements and announcements for subjects they teach
            query += ` AND (a.subject = 'General' OR a.subject IN (
                SELECT s.name 
                FROM subject_assignments sa 
                JOIN subjects s ON sa.subject_id = s.id 
                WHERE sa.lecturer_id = $${params.length + 1}
            ) OR a.created_by = $${params.length + 2})`;
            params.push(userId, userId);
        }
        // Admin sees all announcements
        
        query += ` ORDER BY a.date DESC, a.created_at DESC`;
        
        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Error fetching announcements:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create new announcement (Admin and Lecturers only)
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { title, type, subject, image_url, date } = req.body;
        const created_by = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission to create announcements
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can create announcements' });
        }

        // Validate required fields
        if (!title || !type || !date) {
            return res.status(400).json({ error: 'Title, type, and date are required' });
        }

        // For lecturers, ensure they only create announcements for subjects they teach
        if (userRole === 'lecturer' && subject && subject !== 'General') {
            const subjectCheck = await db.query(
                `SELECT 1 FROM subject_assignments sa 
                 JOIN subjects s ON sa.subject_id = s.id 
                 WHERE sa.lecturer_id = $1 AND s.name = $2`,
                [created_by, subject]
            );
            
            if (subjectCheck.rows.length === 0) {
                return res.status(403).json({ 
                    error: 'You can only create announcements for subjects you teach or General announcements' 
                });
            }
        }

        const result = await db.query(
            `INSERT INTO announcements (title, type, subject, image_url, date, created_by) 
             VALUES ($1, $2, $3, $4, $5, $6) 
             RETURNING *`,
            [title, type, subject || 'General', image_url || '', date, created_by]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error creating announcement:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get announcement by ID
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const userRole = req.user.role;
        const userId = req.user.id;

        let query = `
            SELECT 
                a.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email
            FROM announcements a
            JOIN users u ON a.created_by = u.id
            WHERE a.id = $1
        `;
        const params = [id];

        // Add role-based filtering
        if (userRole === 'student') {
            query += ` AND (a.subject = 'General' OR a.subject IN (
                SELECT s.name 
                FROM subject_enrollments se 
                JOIN subjects s ON se.subject_id = s.id 
                WHERE se.student_id = $2
            ))`;
            params.push(userId);
        } else if (userRole === 'lecturer') {
            query += ` AND (a.subject = 'General' OR a.subject IN (
                SELECT s.name 
                FROM subject_assignments sa 
                JOIN subjects s ON sa.subject_id = s.id 
                WHERE sa.lecturer_id = $2
            ) OR a.created_by = $3)`;
            params.push(userId, userId);
        }

        const result = await db.query(query, params);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Announcement not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error fetching announcement:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update announcement (only by creator or admin)
router.put('/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { title, type, subject, image_url, date } = req.body;
        const userId = req.user.id;
        const userRole = req.user.role;

        // Check if announcement exists and user has permission
        const existingAnnouncement = await db.query(
            'SELECT * FROM announcements WHERE id = $1',
            [id]
        );

        if (existingAnnouncement.rows.length === 0) {
            return res.status(404).json({ error: 'Announcement not found' });
        }

        const announcement = existingAnnouncement.rows[0];

        // Check permissions
        if (userRole !== 'admin' && announcement.created_by !== userId) {
            return res.status(403).json({ error: 'You can only edit your own announcements' });
        }

        // For lecturers, validate subject access
        if (userRole === 'lecturer' && subject && subject !== 'General') {
            const subjectCheck = await db.query(
                `SELECT 1 FROM subject_assignments sa 
                 JOIN subjects s ON sa.subject_id = s.id 
                 WHERE sa.lecturer_id = $1 AND s.name = $2`,
                [userId, subject]
            );
            
            if (subjectCheck.rows.length === 0) {
                return res.status(403).json({ 
                    error: 'You can only assign announcements to subjects you teach' 
                });
            }
        }

        const result = await db.query(
            `UPDATE announcements 
             SET title = $1, type = $2, subject = $3, image_url = $4, date = $5, updated_at = CURRENT_TIMESTAMP
             WHERE id = $6 
             RETURNING *`,
            [title, type, subject || 'General', image_url || '', date, id]
        );

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error updating announcement:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete announcement (only by creator or admin)
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const userRole = req.user.role;

        // Check if announcement exists and user has permission
        const existingAnnouncement = await db.query(
            'SELECT * FROM announcements WHERE id = $1',
            [id]
        );

        if (existingAnnouncement.rows.length === 0) {
            return res.status(404).json({ error: 'Announcement not found' });
        }

        const announcement = existingAnnouncement.rows[0];

        // Check permissions
        if (userRole !== 'admin' && announcement.created_by !== userId) {
            return res.status(403).json({ error: 'You can only delete your own announcements' });
        }

        await db.query('DELETE FROM announcements WHERE id = $1', [id]);

        res.json({ message: 'Announcement deleted successfully' });
    } catch (error) {
        console.error('Error deleting announcement:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;