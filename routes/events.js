const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

// ========== PUBLIC ROUTES (should come before :id routes) ==========

// Get user's registered events - MUST COME BEFORE :id ROUTES
router.get('/my-registrations', authenticateToken, async (req, res) => {
    try {
        const query = `
            SELECT 
                e.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email,
                er.registration_date
            FROM event_registrations er
            JOIN events e ON er.event_id = e.id
            JOIN users u ON e.created_by = u.id
            WHERE er.user_id = $1 AND er.status = 'registered'
            ORDER BY e.date DESC, er.registration_date DESC
        `;
        
        const result = await db.query(query, [req.user.id]);
        
        res.json({
            events: result.rows,
            count: result.rows.length
        });
    } catch (error) {
        console.error('Error fetching registered events:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ========== EVENT CRUD ROUTES ==========

// Get all events
router.get('/', authenticateToken, async (req, res) => {
    try {
        const query = `
            SELECT 
                e.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email,
                EXISTS(
                    SELECT 1 FROM event_registrations er 
                    WHERE er.event_id = e.id AND er.user_id = $1 AND er.status = 'registered'
                ) as is_registered
            FROM events e
            JOIN users u ON e.created_by = u.id
            ORDER BY e.date DESC, e.created_at DESC
        `;
        
        const result = await db.query(query, [req.user.id]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error fetching events:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create new event (Admin and Lecturers only)
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { title, description, location, image_url, date } = req.body;
        const created_by = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission to create events
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can create events' });
        }

        // Validate required fields
        if (!title || !location || !date) {
            return res.status(400).json({ error: 'Title, location, and date are required' });
        }

        const result = await db.query(
            `INSERT INTO events (title, description, location, image_url, date, created_by) 
             VALUES ($1, $2, $3, $4, $5, $6) 
             RETURNING *`,
            [title, description || '', location, image_url || '', date, created_by]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error creating event:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ========== EVENT BY ID ROUTES ==========

// Get event by ID
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const query = `
            SELECT 
                e.*,
                u.first_name,
                u.last_name,
                u.email as created_by_email,
                EXISTS(
                    SELECT 1 FROM event_registrations er 
                    WHERE er.event_id = e.id AND er.user_id = $1 AND er.status = 'registered'
                ) as is_registered
            FROM events e
            JOIN users u ON e.created_by = u.id
            WHERE e.id = $2
        `;
        
        const result = await db.query(query, [req.user.id, eventId]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }
        
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error fetching event:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ========== EVENT REGISTRATION ROUTES ==========

// Register for an event
router.post('/:id/register', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;

        // Check if event exists
        const eventCheck = await db.query(
            'SELECT id FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        // Check if user is already registered
        const existingRegistration = await db.query(
            'SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND status = $3',
            [eventId, userId, 'registered']
        );

        if (existingRegistration.rows.length > 0) {
            return res.status(400).json({ error: 'You are already registered for this event' });
        }

        // Register user for event
        const result = await db.query(
            `INSERT INTO event_registrations (event_id, user_id) 
             VALUES ($1, $2) 
             RETURNING *`,
            [eventId, userId]
        );

        res.status(201).json({
            message: 'Successfully registered for event',
            registration: result.rows[0]
        });
    } catch (error) {
        console.error('Error registering for event:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Cancel registration for an event
router.delete('/:id/unregister', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;

        // Check if registration exists
        const existingRegistration = await db.query(
            'SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND status = $3',
            [eventId, userId, 'registered']
        );

        if (existingRegistration.rows.length === 0) {
            return res.status(404).json({ error: 'You are not registered for this event' });
        }

        // Cancel registration (soft delete by updating status)
        await db.query(
            'UPDATE event_registrations SET status = $1 WHERE event_id = $2 AND user_id = $3',
            ['cancelled', eventId, userId]
        );

        res.json({ message: 'Registration cancelled successfully' });
    } catch (error) {
        console.error('Error cancelling registration:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Check registration status for an event
router.get('/:id/registration-status', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;

        const result = await db.query(
            'SELECT id, registration_date FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND status = $3',
            [eventId, userId, 'registered']
        );

        res.json({
            isRegistered: result.rows.length > 0,
            registration: result.rows[0] || null
        });
    } catch (error) {
        console.error('Error checking registration status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get event participants (for event organizers)
router.get('/:id/participants', authenticateToken, async (req, res) => {0   
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;

        // Check if user is event creator or admin
        const eventCheck = await db.query(
            'SELECT created_by FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const eventCreator = eventCheck.rows[0].created_by;
        const userRole = req.user.role;

    //    if (userRole !== 'admin' && eventCreator !== userId) {
      //      return res.status(403).json({ error: 'Only event organizers can view participants' });
        //}

        const query = `
            SELECT 
                u.id,
                u.first_name,
                u.last_name,
                u.email,
                u.role,
                er.registration_date
            FROM event_registrations er
            JOIN users u ON er.user_id = u.id
            WHERE er.event_id = $1 AND er.status = 'registered'
            ORDER BY er.registration_date DESC
        `;
        
        const result = await db.query(query, [eventId]);
        
        res.json({
            participants: result.rows,
            count: result.rows.length
        });
    } catch (error) {
        console.error('Error fetching event participants:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ========== EVENT ATTENDANCE ROUTES ==========

// Get event attendance records (for lecturers/admin)
router.get('/:id/attendance', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission (admin or lecturer)
        // if (userRole !== 'admin' && userRole !== 'lecturer') {
        //     return res.status(403).json({ error: 'Only admins and lecturers can view attendance' });
        // }

        // Check if user is event creator or admin
        const eventCheck = await db.query(
            'SELECT created_by FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const eventCreator = eventCheck.rows[0].created_by;
        
        // // Allow access to event creator or any admin
        // if (userRole !== 'admin' && eventCreator !== userId) {
        //     return res.status(403).json({ 
        //         error: 'Only event organizers or admins can view attendance' 
        //     });
        // }

        // Get attendance records with student details
        const query = `
            SELECT 
                ea.*,
                u.first_name,
                u.last_name,
                u.email,
                u.role,
                er.registration_date,
                marker.first_name as marked_by_first_name,
                marker.last_name as marked_by_last_name
            FROM event_attendance ea
            JOIN users u ON ea.student_id = u.id
            JOIN users marker ON ea.marked_by = marker.id
            LEFT JOIN event_registrations er ON ea.event_id = er.event_id AND ea.student_id = er.user_id
            WHERE ea.event_id = $1
            ORDER BY u.first_name, u.last_name
        `;
        
        const result = await db.query(query, [eventId]);
        
        res.json({
            attendance: result.rows,
            count: result.rows.length
        });
    } catch (error) {
        console.error('Error fetching event attendance:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Mark attendance for a student
router.post('/:id/attendance/:studentId', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        const studentId = req.params.studentId;
        
        // Validate UUID formats
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId) || !uuidRegex.test(studentId)) {
            return res.status(400).json({ error: 'Invalid ID format' });
        }

        const { status, notes } = req.body;
        const markedBy = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission (admin or lecturer)
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can mark attendance' });
        }

        // Validate required fields
        if (!status) {
            return res.status(400).json({ error: 'Attendance status is required' });
        }

        // Validate status
        const validStatuses = ['present', 'absent'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: 'Invalid attendance status' });
        }

        // Check if event exists
        const eventCheck = await db.query(
            'SELECT created_by FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const eventCreator = eventCheck.rows[0].created_by;
        
        // Allow access to event creator or any admin
        // if (userRole !== 'admin' && eventCreator !== markedBy) {
        //     return res.status(403).json({ 
        //         error: 'Only event organizers or admins can mark attendance' 
        //     });
        // }

        // Check if student exists and is actually a student
        const studentCheck = await db.query(
            'SELECT id, role FROM users WHERE id = $1',
            [studentId]
        );

        if (studentCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Student not found' });
        }

        if (studentCheck.rows[0].role !== 'student') {
            return res.status(400).json({ error: 'Can only mark attendance for students' });
        }

        // Check if student is registered for the event
        const registrationCheck = await db.query(
            'SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND status = $3',
            [eventId, studentId, 'registered']
        );

        if (registrationCheck.rows.length === 0) {
            return res.status(400).json({ error: 'Student is not registered for this event' });
        }

        // Insert or update attendance record
        const result = await db.query(
            `INSERT INTO event_attendance (event_id, student_id, marked_by, status, notes)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (event_id, student_id) 
             DO UPDATE SET 
                status = EXCLUDED.status,
                notes = EXCLUDED.notes,
                marked_by = EXCLUDED.marked_by,
                marked_at = CURRENT_TIMESTAMP
             RETURNING *`,
            [eventId, studentId, markedBy, status, notes || '']
        );

        res.json({
            message: 'Attendance marked successfully',
            attendance: result.rows[0]
        });
    } catch (error) {
        console.error('Error marking attendance:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Bulk mark attendance for multiple students
router.post('/:id/attendance/bulk', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        const { attendanceRecords } = req.body; // Array of { studentId, status, notes }
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const markedBy = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission (admin or lecturer)
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can mark attendance' });
        }

        // Validate required fields
        if (!attendanceRecords || !Array.isArray(attendanceRecords)) {
            return res.status(400).json({ error: 'Attendance records array is required' });
        }

        // Check if event exists
        const eventCheck = await db.query(
            'SELECT created_by FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const eventCreator = eventCheck.rows[0].created_by;
        
        // Allow access to event creator or any admin
        if (userRole !== 'admin' && eventCreator !== markedBy) {
            return res.status(403).json({ 
                error: 'Only event organizers or admins can mark attendance' 
            });
        }

        const results = [];
        const errors = [];

        // Process each attendance record
        for (const record of attendanceRecords) {
            try {
                const { studentId, status, notes } = record;

                // Validate record
                if (!studentId || !status) {
                    errors.push({ studentId, error: 'Missing studentId or status' });
                    continue;
                }

                // Validate UUID
                if (!uuidRegex.test(studentId)) {
                    errors.push({ studentId, error: 'Invalid student ID format' });
                    continue;
                }

                // Validate status
                const validStatuses = ['present', 'absent'];
                if (!validStatuses.includes(status)) {
                    errors.push({ studentId, error: 'Invalid attendance status' });
                    continue;
                }

                // Check if student exists and is registered
                const studentCheck = await db.query(
                    'SELECT role FROM users WHERE id = $1',
                    [studentId]
                );

                if (studentCheck.rows.length === 0) {
                    errors.push({ studentId, error: 'Student not found' });
                    continue;
                }

                if (studentCheck.rows[0].role !== 'student') {
                    errors.push({ studentId, error: 'User is not a student' });
                    continue;
                }

                const registrationCheck = await db.query(
                    'SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND status = $3',
                    [eventId, studentId, 'registered']
                );

                if (registrationCheck.rows.length === 0) {
                    errors.push({ studentId, error: 'Student not registered for event' });
                    continue;
                }

                // Insert or update attendance
                const result = await db.query(
                    `INSERT INTO event_attendance (event_id, student_id, marked_by, status, notes)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (event_id, student_id) 
                     DO UPDATE SET 
                        status = EXCLUDED.status,
                        notes = EXCLUDED.notes,
                        marked_by = EXCLUDED.marked_by,
                        marked_at = CURRENT_TIMESTAMP
                     RETURNING *`,
                    [eventId, studentId, markedBy, status, notes || '']
                );

                results.push(result.rows[0]);
            } catch (error) {
                errors.push({ studentId: record.studentId, error: error.message });
            }
        }

        res.json({
            message: `Attendance marked for ${results.length} students`,
            successful: results.length,
            failed: errors.length,
            results: results,
            errors: errors
        });
    } catch (error) {
        console.error('Error in bulk attendance:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get attendance summary for an event
router.get('/:id/attendance/summary', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        // Validate UUID format
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(eventId)) {
            return res.status(400).json({ error: 'Invalid event ID format' });
        }

        const userId = req.user.id;
        const userRole = req.user.role;

        // Check if user has permission (admin or lecturer)
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can view attendance summary' });
        }

        // Check if event exists and user has access
        const eventCheck = await db.query(
            'SELECT created_by FROM events WHERE id = $1',
            [eventId]
        );

        if (eventCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const eventCreator = eventCheck.rows[0].created_by;
        
        if (userRole !== 'admin' && eventCreator !== userId) {
            return res.status(403).json({ 
                error: 'Only event organizers or admins can view attendance summary' 
            });
        }

        // Get total registered students count
        const registeredCount = await db.query(
            'SELECT COUNT(*) FROM event_registrations WHERE event_id = $1 AND status = $2',
            [eventId, 'registered']
        );

        // Get attendance summary by status
        const attendanceSummary = await db.query(
            `SELECT 
                status,
                COUNT(*) as count
             FROM event_attendance 
             WHERE event_id = $1
             GROUP BY status`,
            [eventId]
        );

        // Get students without attendance records
        const missingAttendance = await db.query(
            `SELECT 
                u.id,
                u.first_name,
                u.last_name,
                u.email
             FROM event_registrations er
             JOIN users u ON er.user_id = u.id
             WHERE er.event_id = $1 AND er.status = $2
             AND NOT EXISTS (
                 SELECT 1 FROM event_attendance ea 
                 WHERE ea.event_id = $1 AND ea.student_id = u.id
             )`,
            [eventId, 'registered']
        );

        const summary = {
            totalRegistered: parseInt(registeredCount.rows[0].count),
            attendanceByStatus: attendanceSummary.rows,
            missingAttendance: missingAttendance.rows,
            missingCount: missingAttendance.rows.length
        };

        res.json(summary);
    } catch (error) {
        console.error('Error fetching attendance summary:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;