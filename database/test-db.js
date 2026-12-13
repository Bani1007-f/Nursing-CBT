require("dotenv").config();

const db = require("./db");

async function testDatabase() {
    try {
        await db.ready;

        const result = await db.prepare(`
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
            ORDER BY table_name
        `).all();

        console.log("PostgreSQL database test successful.");
        console.table(result);
    } catch (error) {
        console.error("Database test failed:", error.message);
        process.exitCode = 1;
    } finally {
        await db.close();
    }
}

testDatabase();