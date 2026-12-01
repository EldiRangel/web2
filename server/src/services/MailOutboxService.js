// Gestiona la cola de correos salientes en la tabla mail_outbox
'use strict';

const pool = require('../../config/database');

/**
 * Servicio de cola de correos salientes (outbox).
 *
 * Los correos no se envian directamente por SMTP en este modulo; se insertan
 * en la tabla mail_outbox con estado PENDIENTE. Un proceso separado (o el
 * mismo servidor en produccion) puede leer la cola y enviarlos via SMTP.
 */
class MailOutboxService {
    // Inserta un correo nuevo en estado PENDIENTE
    async encolar({ toEmail, toName, subject, bodyText, bodyHtml, template, templateData }) {
        const result = await pool.query(
            `INSERT INTO mail_outbox
                 (to_email, to_name, subject, body_text, body_html, template, template_data, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'PENDIENTE')
             RETURNING id, to_email, subject, status, created_at`,
            [
                toEmail,
                toName || null,
                subject,
                bodyText || null,
                bodyHtml || null,
                template || null,
                templateData ? JSON.stringify(templateData) : null
            ]
        );
        return result.rows[0];
    }

    // Lista la cola con filtros y paginacion opcional
    async listar({ estado = null, limite = 100, paginado = false, offset = 0 } = {}) {
        const conditions = [];
        const params = [];

        if (estado) {
            params.push(estado);
            conditions.push(`status = $${params.length}`);
        }

        const where = conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')}`
            : '';

        const safeLimit = Math.max(1, Math.min(Number(limite) || 100, 500));
        const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));

        const result = await pool.query(
            `SELECT id, to_email, to_name, subject, template, status, intentos,
                    enviado_en, error, created_at
             FROM mail_outbox
             ${where}
             ORDER BY created_at DESC
             LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, safeLimit, safeOffset]
        );

        const rows = result.rows.map(row => ({
            id: row.id,
            toEmail: row.to_email,
            toName: row.to_name,
            subject: row.subject,
            template: row.template,
            status: row.status,
            intentos: row.intentos,
            enviadoEn: row.enviado_en,
            error: row.error,
            createdAt: row.created_at
        }));

        if (!paginado) return rows;

        const count = await pool.query(
            `SELECT COUNT(*)::int AS total FROM mail_outbox ${where}`,
            params
        );

        return {
            rows,
            total: count.rows[0] ? Number(count.rows[0].total) : 0,
            offset: safeOffset,
            limit: safeLimit
        };
    }

    // Marca un correo como enviado
    async marcarEnviado(id) {
        await pool.query(
            `UPDATE mail_outbox
             SET status = 'ENVIADO', enviado_en = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [id]
        );
    }

    // Marca un correo como fallido y suma un intento
    async marcarFallido(id, errorMensaje) {
        await pool.query(
            `UPDATE mail_outbox
             SET status = 'FALLIDO',
                 intentos = intentos + 1,
                 error = $2
             WHERE id = $1`,
            [id, errorMensaje]
        );
    }

}

module.exports = MailOutboxService;
