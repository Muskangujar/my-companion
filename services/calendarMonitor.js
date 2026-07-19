// Calendar monitor — reads upcoming meetings from Microsoft 365 / Teams
// via the Microsoft Graph API.
//
// Requires an Azure AD App Registration with the following:
//   - Redirect URI: http://localhost  (Mobile and desktop applications)
//   - API permissions: Calendars.Read (delegated)
//   - "Allow public client flows" enabled
//
// The user must fill in clientId and tenantId in config.json.
// On first run, the app will use the Device Code flow to authenticate
// (a code is printed to the console; paste it at https://microsoft.com/devicelogin).
// After that, tokens are cached in memory for the session.

const https = require("https");

let timer = null;
let accessToken = null;
let tokenExpiry = 0;
let notifiedEventIds = new Set();

// ── Helpers ───────────────────────────────────────────────────────────

function httpsRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, options, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function postForm(url, params) {
  const body = new URLSearchParams(params).toString();
  return httpsRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

// ── Device Code OAuth2 Flow ───────────────────────────────────────────

async function authenticate(clientId, tenantId) {
  const authority = `https://login.microsoftonline.com/${tenantId}`;
  const scope = "Calendars.Read offline_access";

  // Step 1: Request a device code
  const codeRes = await postForm(`${authority}/oauth2/v2.0/devicecode`, {
    client_id: clientId,
    scope,
  });

  if (!codeRes.data.device_code) {
    console.error("[Calendar] Device code request failed:", codeRes.data);
    return null;
  }

  const { device_code, user_code, verification_uri, interval, expires_in } =
    codeRes.data;

  console.log("──────────────────────────────────────────────────");
  console.log(`[Companion] Sign in to connect your calendar:`);
  console.log(`  Go to: ${verification_uri}`);
  console.log(`  Enter code: ${user_code}`);
  console.log("──────────────────────────────────────────────────");

  // Step 2: Poll for token
  const deadline = Date.now() + expires_in * 1000;
  const pollInterval = (interval || 5) * 1000;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, pollInterval));

    const tokenRes = await postForm(`${authority}/oauth2/v2.0/token`, {
      client_id: clientId,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code,
    });

    if (tokenRes.data.access_token) {
      console.log("[Companion] Calendar connected successfully!");
      accessToken = tokenRes.data.access_token;
      // Set expiry with 5-minute buffer
      tokenExpiry = Date.now() + (tokenRes.data.expires_in - 300) * 1000;
      return accessToken;
    }

    if (
      tokenRes.data.error &&
      tokenRes.data.error !== "authorization_pending"
    ) {
      console.error("[Calendar] Auth failed:", tokenRes.data.error_description);
      return null;
    }
  }

  console.error("[Calendar] Authentication timed out.");
  return null;
}

// ── Calendar Fetch ────────────────────────────────────────────────────

async function fetchUpcomingEvents() {
  if (!accessToken || Date.now() > tokenExpiry) {
    return [];
  }

  const now = new Date();
  const later = new Date(now.getTime() + 15 * 60 * 1000); // Next 15 minutes

  const startStr = now.toISOString();
  const endStr = later.toISOString();

  const url = new URL("https://graph.microsoft.com/v1.0/me/calendarView");
  url.searchParams.set("startDateTime", startStr);
  url.searchParams.set("endDateTime", endStr);
  url.searchParams.set("$select", "id,subject,start,end");
  url.searchParams.set("$orderby", "start/dateTime");
  url.searchParams.set("$top", "5");

  try {
    const res = await httpsRequest(url.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 200 && res.data.value) {
      return res.data.value;
    }
  } catch (err) {
    console.error("[Calendar] Fetch error:", err.message);
  }

  return [];
}

// ── Main Loop ─────────────────────────────────────────────────────────

function start(mainWindow, config) {
  const { clientId, tenantId } = config.calendar || {};

  if (!clientId || !tenantId) {
    console.log(
      "[Companion] Calendar not configured — fill in clientId and tenantId in config.json to connect Teams."
    );
    return;
  }

  // Authenticate on startup
  authenticate(clientId, tenantId).then((token) => {
    if (!token) return;

    // Poll for upcoming meetings every 5 minutes
    timer = setInterval(async () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;

      const events = await fetchUpcomingEvents();

      for (const event of events) {
        if (notifiedEventIds.has(event.id)) continue;
        notifiedEventIds.add(event.id);

        const startTime = new Date(event.start.dateTime + "Z");
        const minsUntil = Math.round((startTime - Date.now()) / 60000);
        const timeLabel =
          minsUntil <= 1 ? "starting now" : `in ${minsUntil} minutes`;

        mainWindow.webContents.send("companion:notify", {
          tag: "Meetings",
          message: `"${event.subject}" is ${timeLabel}.`,
        });
      }

      // Clean up old event IDs (keep set from growing forever)
      if (notifiedEventIds.size > 200) {
        const arr = [...notifiedEventIds];
        notifiedEventIds = new Set(arr.slice(-50));
      }
    }, 5 * 60 * 1000); // Every 5 minutes

    // Also run immediately after auth
    if (timer) {
      // Trigger first check after a short delay
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        fetchUpcomingEvents().then((events) => {
          for (const event of events) {
            if (notifiedEventIds.has(event.id)) continue;
            notifiedEventIds.add(event.id);

            const startTime = new Date(event.start.dateTime + "Z");
            const minsUntil = Math.round((startTime - Date.now()) / 60000);
            const timeLabel =
              minsUntil <= 1 ? "starting now" : `in ${minsUntil} minutes`;

            mainWindow.webContents.send("companion:notify", {
              tag: "Meetings",
              message: `"${event.subject}" is ${timeLabel}.`,
            });
          }
        });
      }, 3000);
    }
  });
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { start, stop };
