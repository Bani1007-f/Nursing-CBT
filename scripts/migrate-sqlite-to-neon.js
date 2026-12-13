require("dotenv").config();

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const db = require("../database/db");

const sqlitePath = path.join(__dirname, "..", "database", "cbt.db");

async function migrate() {
    if (!fs.existsSync(sqlitePath)) {
        throw new Error(
            `SQLite database was not found at ${sqlitePath}. ` +
            "Make sure your original database/cbt.db is still in this project."
        );
    }

    await db.ready;

    const sqlite = new Database(sqlitePath, {
        readonly: true,
        fileMustExist: true
    });

    const client = await db.pool.connect();

    try {
        const existing = await client.query(`
            SELECT
                (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM test_attempts) AS attempts,
                (SELECT COUNT(*) FROM attempt_questions) AS questions
        `);

        const targetCounts = existing.rows[0];

        if (
            Number(targetCounts.users) > 0 ||
            Number(targetCounts.attempts) > 0 ||
            Number(targetCounts.questions) > 0
        ) {
            throw new Error(
                "The Neon database already contains records. " +
                "Migration stopped to avoid overwriting production data."
            );
        }

        const userColumns = new Set(
            sqlite.pragma("table_info(users)").map(column => column.name)
        );

        const users = sqlite.prepare(`
            SELECT
                id,
                name,
                email,
                password_hash,
                created_at
                ${userColumns.has("role") ? ", role" : ""}
            FROM users
            ORDER BY id
        `).all();

        const attempts = sqlite.prepare(`
            SELECT
                id,
                user_id,
                course,
                topic,
                score,
                total_questions,
                percentage,
                time_taken,
                completed_at
            FROM test_attempts
            ORDER BY id
        `).all();

        const questions = sqlite.prepare(`
            SELECT
                id,
                attempt_id,
                question_id,
                selected_answer,
                correct_answer,
                is_correct
            FROM attempt_questions
            ORDER BY id
        `).all();

        console.log("Local SQLite records found:");
        console.log(`Users: ${users.length}`);
        console.log(`Test attempts: ${attempts.length}`);
        console.log(`Attempt questions: ${questions.length}`);

        await client.query("BEGIN");

        for (const user of users) {
            await client.query(`
                INSERT INTO users (
                    id, name, email, password_hash, created_at, role
                )
                VALUES ($1, $2, $3, $4, $5, $6)
            `, [
                user.id,
                user.name,
                user.email,
                user.password_hash,
                user.created_at || new Date(),
                user.role || "user"
            ]);
        }

        for (const attempt of attempts) {
            await client.query(`
                INSERT INTO test_attempts (
                    id,
                    user_id,
                    course,
                    topic,
                    score,
                    total_questions,
                    percentage,
                    time_taken,
                    completed_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            `, [
                attempt.id,
                attempt.user_id,
                attempt.course,
                attempt.topic,
                attempt.score,
                attempt.total_questions,
                attempt.percentage,
                attempt.time_taken,
                attempt.completed_at || new Date()
            ]);
        }

        for (const question of questions) {
            await client.query(`
                INSERT INTO attempt_questions (
                    id,
                    attempt_id,
                    question_id,
                    selected_answer,
                    correct_answer,
                    is_correct
                )
                VALUES ($1, $2, $3, $4, $5, $6)
            `, [
                question.id,
                question.attempt_id,
                question.question_id,
                question.selected_answer,
                question.correct_answer,
                question.is_correct
            ]);
        }

        // Move PostgreSQL sequences forward so future inserts don't reuse IDs.
        for (const table of ["users", "test_attempts", "attempt_questions"]) {
            await client.query(`
                SELECT setval(
                    pg_get_serial_sequence($1, 'id'),
                    COALESCE((SELECT MAX(id) FROM ${table}), 1),
                    EXISTS(SELECT 1 FROM ${table})
                )
            `, [table]);
        }

        await client.query("COMMIT");

        console.log("\nMigration completed successfully.");
        console.log("Your user IDs, password hashes, roles and test history were preserved.");
        console.log("Password-reset tokens were not migrated; any old reset links must be requested again.");
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (_) {
            // The transaction may not have started.
        }
        throw error;
    } finally {
        client.release();
        sqlite.close();
    }
}

migrate()
    .catch(error => {
        console.error("\nMigration failed:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await db.close();
    });
