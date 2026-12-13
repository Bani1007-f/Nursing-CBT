const { Pool, types } = require("pg");

// PostgreSQL returns COUNT/SUM as int8 strings by default.
// Parse these as numbers to preserve the numeric behaviour the app had with SQLite.
types.setTypeParser(20, (value) => Number(value)); // int8
types.setTypeParser(1700, (value) => Number(value)); // numeric

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing. Add your Neon connection string to .env.");
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
});

function convertSql(sql, params = []) {
    let values = [];

    if (Array.isArray(params)) {
        let index = 0;
        const text = sql.replace(/\?/g, () => {
            index += 1;
            values.push(params[index - 1]);
            return `$${index}`;
        });
        return { text, values };
    }

    if (params && typeof params === "object") {
        const indexes = new Map();
        const text = sql.replace(/@([A-Za-z_][A-Za-z0-9_]*)/g, (_, name) => {
            if (!Object.prototype.hasOwnProperty.call(params, name)) {
                throw new Error(`Missing SQL parameter: ${name}`);
            }

            if (!indexes.has(name)) {
                indexes.set(name, indexes.size + 1);
                values.push(params[name]);
            }

            return `$${indexes.get(name)}`;
        });

        return { text, values };
    }

    return { text: sql, values: [] };
}

function createQueryInterface(queryable) {
    return {
        prepare(sql) {
            return {
                async get(...params) {
                    const bindParams = params.length === 1 &&
                        params[0] &&
                        typeof params[0] === "object" &&
                        !Array.isArray(params[0])
                        ? params[0]
                        : params;
                    const converted = convertSql(sql, bindParams);
                    const result = await queryable.query(
                        converted.text,
                        converted.values
                    );
                    return result.rows[0];
                },

                async all(...params) {
                    const bindParams = params.length === 1 &&
                        params[0] &&
                        typeof params[0] === "object" &&
                        !Array.isArray(params[0])
                        ? params[0]
                        : params;
                    const converted = convertSql(sql, bindParams);
                    const result = await queryable.query(
                        converted.text,
                        converted.values
                    );
                    return result.rows;
                },

                async run(...params) {
                    const bindParams = params.length === 1 &&
                        params[0] &&
                        typeof params[0] === "object" &&
                        !Array.isArray(params[0])
                        ? params[0]
                        : params;
                    let statement = sql.trim().replace(/;$/, "");
                    const isInsert = /^\s*INSERT\b/i.test(statement);

                    if (
                        isInsert &&
                        !/\bRETURNING\b/i.test(statement)
                    ) {
                        statement += " RETURNING id";
                    }

                    const converted = convertSql(statement, bindParams);
                    const result = await queryable.query(
                        converted.text,
                        converted.values
                    );

                    return {
                        changes: result.rowCount,
                        lastInsertRowid: result.rows[0]?.id
                    };
                }
            };
        }
    };
}

const db = {
    ...createQueryInterface(pool),
    pool,

    async transaction(callback) {
        const client = await pool.connect();

        try {
            await client.query("BEGIN");
            const tx = createQueryInterface(client);
            const result = await callback(tx);
            await client.query("COMMIT");
            return result;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    },

    async close() {
        await pool.end();
    }
};

db.ready = (async () => {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            role TEXT NOT NULL DEFAULT 'user'
        );

        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at BIGINT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
        ON password_reset_tokens(user_id);

        CREATE TABLE IF NOT EXISTS test_attempts (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            course TEXT NOT NULL,
            topic TEXT NOT NULL,
            score INTEGER NOT NULL,
            total_questions INTEGER NOT NULL,
            percentage DOUBLE PRECISION NOT NULL,
            time_taken INTEGER,
            completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_test_attempts_user
        ON test_attempts(user_id);

        CREATE TABLE IF NOT EXISTS attempt_questions (
            id SERIAL PRIMARY KEY,
            attempt_id INTEGER NOT NULL REFERENCES test_attempts(id) ON DELETE CASCADE,
            question_id TEXT,
            selected_answer TEXT,
            correct_answer TEXT,
            is_correct SMALLINT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_attempt_questions_attempt
        ON attempt_questions(attempt_id);
    `);

    console.log("Neon PostgreSQL database ready.");
})();

module.exports = db;