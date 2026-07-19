// Calendar monitor — reads upcoming meetings from Microsoft Teams / Outlook.
// Handles two methods:
// 1. LOCAL OUTLOOK (Primary on Windows) — Queries local Outlook process via PowerShell COM object.
//    No Azure AD registration or permissions needed. Works out of the box on corporate laptops.
// 2. MICROSOFT GRAPH API (Fallback) — Uses Azure AD app credentials and device code login flow.

const { exec } = require("child_process");
const https = require("https");

let timer = null;
let graphAccessToken = null;
let graphTokenExpiry = 0;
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

// ── Local Outlook COM Query (Windows only) ───────────────────────────

function checkLocalOutlook(mainWindow) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve(false);
      return;
    }

    // PowerShell script to query Outlook calendar items starting in the next 15 minutes
    const psScript = `
      $ErrorActionPreference = 'Stop'
      try {
        $outlook = New-Object -ComObject Outlook.Application
        $namespace = $outlook.GetNamespace('MAPI')
        $calendar = $namespace.GetDefaultFolder(9) # 9 = olFolderCalendar
        
        $now = Get-Date
        $soon = $now.AddMinutes(15)
        
        # Format dates using InvariantCulture to ensure MM/dd/yyyy hh:mm tt format, which is locale-independent for Outlook Jet query
        $culture = [System.Globalization.CultureInfo]::InvariantCulture
        $nowStr = $now.ToString("MM/dd/yyyy hh:mm tt", $culture)
        $soonStr = $soon.ToString("MM/dd/yyyy hh:mm tt", $culture)
        
        $filter = "[Start] >= '$nowStr' AND [Start] <= '$soonStr'"
        
        $items = $calendar.Items
        $items.IncludeRecurrences = $true
        $items.Sort("[Start]")
        $restricted = $items.Restrict($filter)
        
        foreach ($item in $restricted) {
          # Output format: unique_id;subject;start_time
          Write-Output ($item.EntryID + ';' + $item.Subject + ';' + $item.Start.ToString("o"))
        }
      } catch {
        Exit 1
      }
    `;

    // Minify script onto one line for execution
    const command = `powershell -NoProfile -Command "${psScript.replace(/\s+/g, " ").trim()}"`;

    exec(command, { timeout: 8000 }, (error, stdout) => {
      if (error || !stdout) {
        resolve(false); // Outlook query failed or returned nothing
        return;
      }

      const lines = stdout.split(/\r?\n/).filter(line => line.trim());
      
      for (const line of lines) {
        const parts = line.split(";");
        if (parts.length < 3) continue;

        const [eventId, subject, startTimeStr] = parts;
        if (notifiedEventIds.has(eventId)) continue;
        notifiedEventIds.add(eventId);

        const startTime = new Date(startTimeStr);
        const minsUntil = Math.round((startTime - Date.now()) / 60000);
        const timeLabel = minsUntil <= 1 ? "starting now" : `in ${minsUntil} minutes`;

        mainWindow.webContents.send("companion:notify", {
          tag: "Meetings",
          message: `"${subject}" is ${timeLabel}.`
        });
      }

      resolve(true);
    });
  });
}

// ── Device Code OAuth2 Flow (Cloud Fallback) ─────────────────────────

async function authenticateGraph(clientId, tenantId) {
  const authority = `https://login.microsoftonline.com/${tenantId}`;
  const scope = "Calendars.Read offline_access";

  const codeRes = await postForm(`${authority}/oauth2/v2.0/devicecode`, {
    client_id: clientId,
    scope,
  });

  if (!codeRes.data.device_code) {
    console.error("[Calendar] Device code request failed:", codeRes.data);
    return null;
  }

  const { device_code, user_code, verification_uri, interval, expires_in } = codeRes.data;

  console.log("──────────────────────────────────────────────────");
  console.log(`[Companion] Sign in to connect your calendar:`);
  console.log(`  Go to: ${verification_uri}`);
  console.log(`  Enter code: ${user_code}`);
  console.log("──────────────────────────────────────────────────");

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
      graphAccessToken = tokenRes.data.access_token;
      graphTokenExpiry = Date.now() + (tokenRes.data.expires_in - 300) * 1000;
      return graphAccessToken;
    }

    if (tokenRes.data.error && tokenRes.data.error !== "authorization_pending") {
      console.error("[Calendar] Auth failed:", tokenRes.data.error_description);
      return null;
    }
  }

  console.error("[Calendar] Authentication timed out.");
  return null;
}

async function fetchGraphEvents() {
  if (!graphAccessToken || Date.now() > graphTokenExpiry) return [];

  const now = new Date();
  const later = new Date(now.getTime() + 15 * 60 * 1000);

  const url = new URL("https://graph.microsoft.com/v1.0/me/calendarView");
  url.searchParams.set("startDateTime", now.toISOString());
  url.searchParams.set("endDateTime", later.toISOString());
  url.searchParams.set("$select", "id,subject,start,end");
  url.searchParams.set("$orderby", "start/dateTime");
  url.searchParams.set("$top", "5");

  try {
    const res = await httpsRequest(url.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${graphAccessToken}` },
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
  // Check local Outlook first, poll every 2 minutes
  timer = setInterval(async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    // Try local Outlook first
    const outlookSuccess = await checkLocalOutlook(mainWindow);
    if (outlookSuccess) return;

    // Fallback to Graph API if configured
    const { clientId, tenantId } = config.calendar || {};
    if (clientId && tenantId) {
      if (!graphAccessToken) {
        await authenticateGraph(clientId, tenantId);
      }
      const events = await fetchGraphEvents();
      for (const event of events) {
        if (notifiedEventIds.has(event.id)) continue;
        notifiedEventIds.add(event.id);

        const startTime = new Date(event.start.dateTime + "Z");
        const minsUntil = Math.round((startTime - Date.now()) / 60000);
        const timeLabel = minsUntil <= 1 ? "starting now" : `in ${minsUntil} minutes`;

        mainWindow.webContents.send("companion:notify", {
          tag: "Meetings",
          message: `"${event.subject}" is ${timeLabel}.`
        });
      }
    }
  }, 2 * 60 * 1000); // Check calendar every 2 minutes

  // Run immediate check on start
  setTimeout(async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const outlookSuccess = await checkLocalOutlook(mainWindow);
    if (!outlookSuccess && config.calendar?.clientId && config.calendar?.tenantId) {
      console.log("[Companion] Local Outlook not found, trying Azure Graph API...");
      authenticateGraph(config.calendar.clientId, config.calendar.tenantId);
    }
  }, 5000);
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { start, stop };
