
require("dotenv").config();

const http = require("http");
const crypto = require("crypto");
const { google } = require("googleapis");

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = "http://localhost:3333/oauth2callback";

if (!CLIENT_ID || !CLIENT_SECRET) {
    console.error("Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in .env");
    process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(
    CLIENT_ID,
    CLIENT_SECRET,
    REDIRECT_URI
);

const state = crypto.randomBytes(24).toString("hex");

const authorizationUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/gmail.send"],
    state
});

const server = http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url, "http://localhost:3333");

    if (requestUrl.pathname !== "/oauth2callback") {
        res.writeHead(404);
        return res.end("Not found.");
    }

    if (requestUrl.searchParams.get("state") !== state) {
        res.writeHead(400);
        res.end("Invalid authorization state.");
        server.close();
        return;
    }

    const code = requestUrl.searchParams.get("code");

    if (!code) {
        res.writeHead(400);
        res.end("Authorization code was not provided.");
        server.close();
        return;
    }

    try {
        const { tokens } = await oauth2Client.getToken(code);

        if (!tokens.refresh_token) {
            throw new Error(
                "No refresh token was returned. Try revoking the app's access in your Google Account and run this script again."
            );
        }

        res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8"
        });

        res.end(`
            <h2>Gmail authorization successful!</h2>
            <p>You can close this browser window and return to your Codespace terminal.</p>
        `);

        console.log("\nGMAIL REFRESH TOKEN:\n");
        console.log(tokens.refresh_token);
        console.log("\nCopy this value into your local .env and Render environment variables.");
        console.log("Do not share it or commit it to GitHub.\n");

    } catch (error) {
        console.error("Could not obtain refresh token:", error.message);

        res.writeHead(500);
        res.end("Could not complete authorization. Check your terminal.");
    } finally {
        server.close();
    }
});

server.listen(3333, "127.0.0.1", () => {
    console.log("\nOpen this URL in your browser to authorize Gmail:\n");
    console.log(authorizationUrl);
    console.log("\nWaiting for Google's authorization response...\n");
});
