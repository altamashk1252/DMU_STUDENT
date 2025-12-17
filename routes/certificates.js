const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs').promises;

// Generate certificate for a student
router.post('/events/:eventId/certificates/:studentId', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.eventId;
        const studentId = req.params.studentId;
        const userId = req.user.id;
        const userRole = req.user.role;

        // Check permissions
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can generate certificates' });
        }

        // Get event and student details
        const eventQuery = `
            SELECT e.*, u.first_name as organizer_first_name, u.last_name as organizer_last_name
            FROM events e 
            JOIN users u ON e.created_by = u.id 
            WHERE e.id = $1
        `;
        const eventResult = await db.query(eventQuery, [eventId]);

        if (eventResult.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        const studentQuery = `
            SELECT u.id, u.first_name, u.last_name, u.email, ea.status
            FROM users u
            JOIN event_attendance ea ON u.id = ea.student_id AND ea.event_id = $1
            WHERE u.id = $2 AND u.role = 'student' AND ea.status = 'present'
        `;
        const studentResult = await db.query(studentQuery, [eventId, studentId]);

        if (studentResult.rows.length === 0) {
            return res.status(404).json({ error: 'Student not found or did not attend the event' });
        }

        const event = eventResult.rows[0];
        const student = studentResult.rows[0];

        // Generate PDF
        const pdfBuffer = await generateCertificatePDF(event, student);
        
        // Save to filesystem
        const certificatesDir = path.join(__dirname, '../public/certificates');
        await fs.mkdir(certificatesDir, { recursive: true });
        
        const fileName = `certificate-${eventId}-${studentId}.pdf`;
        const filePath = path.join(certificatesDir, fileName);
        await fs.writeFile(filePath, pdfBuffer);

        const certificateUrl = `/certificates/${fileName}`;

        // Save certificate record in database
        const certificateResult = await db.query(
            `INSERT INTO event_certificates 
             (event_id, student_id, generated_by, certificate_url, certificate_path) 
             VALUES ($1, $2, $3, $4, $5) 
             RETURNING *`,
            [eventId, studentId, userId, certificateUrl, filePath]
        );

        res.json({
            message: 'Certificate generated successfully',
            certificate: certificateResult.rows[0],
            student: {
                name: `${student.first_name} ${student.last_name}`,
                email: student.email
            }
        });

    } catch (error) {
        console.error('Error generating certificate:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Generate certificates for all attendees
router.post('/events/:eventId/certificates/bulk', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.eventId;
        const userId = req.user.id;
        const userRole = req.user.role;

        // Check permissions
        if (userRole !== 'admin' && userRole !== 'lecturer') {
            return res.status(403).json({ error: 'Only admins and lecturers can generate certificates' });
        }

        // Get event details
        const eventQuery = `
            SELECT e.*, u.first_name as organizer_first_name, u.last_name as organizer_last_name
            FROM events e 
            JOIN users u ON e.created_by = u.id 
            WHERE e.id = $1
        `;
        const eventResult = await db.query(eventQuery, [eventId]);

        if (eventResult.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found' });
        }

        // Get all attendees
        const attendeesQuery = `
            SELECT u.id, u.first_name, u.last_name, u.email, ea.status
            FROM users u
            JOIN event_attendance ea ON u.id = ea.student_id AND ea.event_id = $1
            WHERE u.role = 'student' AND ea.status = 'present'
            ORDER BY u.first_name, u.last_name
        `;
        const attendeesResult = await db.query(attendeesQuery, [eventId]);

        if (attendeesResult.rows.length === 0) {
            return res.status(400).json({ error: 'No students attended this event' });
        }

        const event = eventResult.rows[0];
        const attendees = attendeesResult.rows;

        const results = {
            successful: [],
            failed: []
        };

        // Generate certificates for all attendees
        for (const student of attendees) {
            try {
                const pdfBuffer = await generateCertificatePDF(event, student);
                
                // Save to filesystem
                const certificatesDir = path.join(__dirname, '../public/certificates');
                await fs.mkdir(certificatesDir, { recursive: true });
                
                const fileName = `certificate-${eventId}-${student.id}.pdf`;
                const filePath = path.join(certificatesDir, fileName);
                await fs.writeFile(filePath, pdfBuffer);

                const certificateUrl = `/certificates/${fileName}`;

                // Save certificate record
                const certificateResult = await db.query(
                    `INSERT INTO event_certificates 
                     (event_id, student_id, generated_by, certificate_url, certificate_path) 
                     VALUES ($1, $2, $3, $4, $5) 
                     RETURNING *`,
                    [eventId, student.id, userId, certificateUrl, filePath]
                );

                results.successful.push({
                    studentId: student.id,
                    studentName: `${student.first_name} ${student.last_name}`,
                    certificateId: certificateResult.rows[0].id
                });

            } catch (error) {
                console.error(`Error generating certificate for ${student.first_name}:`, error);
                results.failed.push({
                    studentId: student.id,
                    studentName: `${student.first_name} ${student.last_name}`,
                    error: error.message
                });
            }
        }

        res.json({
            message: `Generated ${results.successful.length} certificates successfully, ${results.failed.length} failed`,
            results: results
        });

    } catch (error) {
        console.error('Error generating bulk certificates:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get student's certificates
router.get('/my-certificates', authenticateToken, async (req, res) => {
    try {
        const studentId = req.user.id;

        const certificatesQuery = `
            SELECT 
                ec.*,
                e.title as event_title,
                e.date as event_date,
                e.location as event_location,
                e.description as event_description,
                generator.first_name as generated_by_first_name,
                generator.last_name as generated_by_last_name
            FROM event_certificates ec
            JOIN events e ON ec.event_id = e.id
            JOIN users generator ON ec.generated_by = generator.id
            WHERE ec.student_id = $1
            ORDER BY ec.generated_at DESC
        `;
        const certificatesResult = await db.query(certificatesQuery, [studentId]);

        res.json({
            certificates: certificatesResult.rows,
            count: certificatesResult.rows.length
        });
    } catch (error) {
        console.error('Error fetching student certificates:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Mark certificate as viewed
router.put('/certificates/:certificateId/view', authenticateToken, async (req, res) => {
    try {
        const certificateId = req.params.certificateId;
        const studentId = req.user.id;

        // Verify the certificate belongs to the student
        const certificateCheck = await db.query(
            'SELECT id FROM event_certificates WHERE id = $1 AND student_id = $2',
            [certificateId, studentId]
        );

        if (certificateCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Certificate not found' });
        }

        // Update viewed status
        const result = await db.query(
            `UPDATE event_certificates 
             SET status = 'viewed', viewed_at = CURRENT_TIMESTAMP 
             WHERE id = $1 
             RETURNING *`,
            [certificateId]
        );

        res.json({
            message: 'Certificate marked as viewed',
            certificate: result.rows[0]
        });
    } catch (error) {
        console.error('Error updating certificate view status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Download certificate
router.get('/certificates/:certificateId/download', authenticateToken, async (req, res) => {
    try {
        const certificateId = req.params.certificateId;
        const userId = req.user.id;
        const userRole = req.user.role;

        // Get certificate details
        const certificateQuery = `
            SELECT ec.*, e.title, u.first_name, u.last_name
            FROM event_certificates ec
            JOIN events e ON ec.event_id = e.id
            JOIN users u ON ec.student_id = u.id
            WHERE ec.id = $1
        `;
        const certificateResult = await db.query(certificateQuery, [certificateId]);

        if (certificateResult.rows.length === 0) {
            return res.status(404).json({ error: 'Certificate not found' });
        }

        const certificate = certificateResult.rows[0];

        // Check if user has permission to download
        if (userRole !== 'admin' && userRole !== 'lecturer' && certificate.student_id !== userId) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Serve the PDF file
        if (certificate.certificate_path && await fs.access(certificate.certificate_path).then(() => true).catch(() => false)) {
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="certificate-${certificate.title}-${certificate.first_name}-${certificate.last_name}.pdf"`);
            
            const fileStream = require('fs').createReadStream(certificate.certificate_path);
            fileStream.pipe(res);
        } else {
            return res.status(404).json({ error: 'Certificate file not found' });
        }

    } catch (error) {
        console.error('Error downloading certificate:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get certificate status for an event
router.get('/events/:eventId/certificates/status', authenticateToken, async (req, res) => {
    try {
        const eventId = req.params.eventId;

        const statusQuery = `
            SELECT 
                COUNT(*) as total_attendees,
                COUNT(ec.id) as certificates_generated,
                COUNT(CASE WHEN ec.status = 'viewed' THEN 1 END) as certificates_viewed,
                MAX(ec.generated_at) as last_generated_at
            FROM event_attendance ea
            LEFT JOIN event_certificates ec ON ea.student_id = ec.student_id AND ea.event_id = ec.event_id
            WHERE ea.event_id = $1 AND ea.status = 'present'
        `;
        const statusResult = await db.query(statusQuery, [eventId]);

        res.json(statusResult.rows[0]);
    } catch (error) {
        console.error('Error getting certificate status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Helper function to generate PDF (same as before)
async function generateCertificatePDF(event, student) {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({ layout: 'landscape', size: 'A4' });
            const buffers = [];
            
            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => {
                const pdfData = Buffer.concat(buffers);
                resolve(pdfData);
            });

            // Certificate design
            const width = doc.page.width;
            const height = doc.page.height;

            // Background and border
            doc.rect(0, 0, width, height).fill('#f8f9fa');
            doc.strokeColor('#bba053')
               .lineWidth(15)
               .rect(30, 30, width - 60, height - 60)
               .stroke();
               const maxWidth =140;
               const maxHeight =70;
            doc.image('assets/dubai_medical_university.png', doc.page.width/2-maxWidth/2, 60, { fit:[maxWidth,maxHeight],align: 'center' });
// Place image 50px from bottom
doc.image('assets/QR_code.png', doc.page.width-150, doc.page.height - maxHeight - 50, { 
    fit: [maxWidth, maxHeight], 
    align: 'center' 
});
            // Content
            doc.fillColor('#2c5aa0')
               .fontSize(24)
               .font('Helvetica-Bold')
               .text('CERTIFICATE OF PARTICIPATION', 0, 160, {width:width, align: 'center' });

            doc.fillColor('#333333')
               .fontSize(18)
               .text('This certificate is awarded to', 0, 220, {width:width, align: 'center' });

            doc.fillColor('#2c5aa0')
               .fontSize(32)
               .font('Helvetica-Bold')
               .text(`${student.first_name} ${student.last_name}`, 0, 250, {width:width, align: 'center' });

            doc.fillColor('#333333')
               .fontSize(16)
               .text('for participating in', 0, 300, {width:width, align: 'center' });

            doc.fillColor('#2c5aa0')
               .fontSize(20)
               .font('Helvetica-Bold')
               .text(`"${event.title}"`,0, 330, {width:width, align: 'center' });

            doc.fillColor('#666666')
               .fontSize(12)
               .text(`Date: ${new Date(event.date).toLocaleDateString()} | Location: ${event.location}`,0, 370, {width:width, align: 'center' });

            // Footer
            doc.fillColor('#bba053')
               .fontSize(22)
               .text('Dubai Medical University',0, height - 160, {width:width, align: 'center' });

            doc.fillColor('#666666')
               .fontSize(10)
               .text('Certificate generated on ' + new Date().toLocaleDateString(),0, height - 100, {width:width, align: 'center' });

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

module.exports = router;