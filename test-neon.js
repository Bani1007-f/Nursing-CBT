require("dotenv").config();


const { Pool } = require("pg");

const pool = new Pool({
connectionString: process.env.DATABASE_URL,
ssl: {
rejectUnauthorized: false
}
});

async function testConnection() {
try {
const result = await pool.query(
  "SELECT NOW() AS current_time, current_database() AS database_name"
);

console.log("Connected to Neon successfully!");
console.log("Database:", result.rows[0].database_name);
console.log("Database time:", result.rows[0].current_time);

} catch (error) {
console.error("Connection failed:", error.message);

} finally {
await pool.end();
}
}

testConnection();
