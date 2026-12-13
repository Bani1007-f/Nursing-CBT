
const { google } = require("googleapis");

// Create an authenticated Gmail API client.
function getGmailClient() {
    const {
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GMAIL_REFRESH_TOKEN
    } = process.env;

    if (
        !GOOGLE_CLIENT_ID ||
        !GOOGLE_CLIENT_SECRET ||
        !GMAIL_REFRESH_TOKEN
    ) {
        throw new Error("Gmail API environment variables are missing.");
    }

    const oauth2Client = new google.auth.OAuth2(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET
    );

    oauth2Client.setCredentials({
        refresh_token: GMAIL_REFRESH_TOKEN
    });

    return google.gmail({
        version: "v1",
        auth: oauth2Client
    });
}


// Send an email through Gmail API.
async function sendGmail({ to, subject, html }) {
    const gmailUser = process.env.GMAIL_USER;

    if (!gmailUser) {
        throw new Error("GMAIL_USER is not configured.");
    }

    const gmail = getGmailClient();

    const message = [
        `From: Nursing CBT <${gmailUser}>`,
        `To: ${to}`,
        `Subject: ${subject}`,
        "MIME-Version: 1.0",
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from(html, "utf8").toString("base64")
    ].join("\r\n");

    const encodedMessage = Buffer
        .from(message)
        .toString("base64url");

    await gmail.users.messages.send({
        userId: "me",
        requestBody: {
            raw: encodedMessage
        }
    });
}

module.exports = { sendGmail };
