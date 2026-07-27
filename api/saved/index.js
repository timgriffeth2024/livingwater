const { TableClient } = require("@azure/data-tables");

module.exports = async function (context, req) {
  // Get client IP — Azure passes it in x-forwarded-for
  const forwarded = req.headers["x-forwarded-for"] || "";
  const ip = forwarded.split(",")[0].trim() || req.headers["client-ip"] || "unknown";

  // Sanitize IP for use as a Table Storage row key
  const rowKey = ip.replace(/[^a-zA-Z0-9]/g, "-");

  const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!connectionString) {
    context.log.error("AZURE_STORAGE_CONNECTION_STRING is not set");
    context.res = { status: 500, body: "Storage not configured" };
    return;
  }

  const client = TableClient.fromConnectionString(connectionString, "salvations");

  // Create table if it doesn't exist yet
  try {
    await client.createTable();
  } catch (e) {
    // Table already exists — that's fine
  }

  // Check for duplicate submission from this IP
  try {
    await client.getEntity("salvation", rowKey);
    // Entity found — already logged
    context.res = {
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "already_logged" })
    };
    return;
  } catch (e) {
    if (e.statusCode !== 404) {
      context.log.error("Error checking entity:", e);
      context.res = { status: 500, body: "Error checking record" };
      return;
    }
  }

  // New submission — save it
  try {
    await client.createEntity({
      partitionKey: "salvation",
      rowKey: rowKey,
      ip: ip,
      submittedAt: new Date().toISOString(),
      userAgent: req.headers["user-agent"] || "unknown"
    });

    context.log(`New salvation recorded — IP: ${ip}`);
    context.res = {
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "saved" })
    };
  } catch (e) {
    context.log.error("Error saving entity:", e);
    context.res = { status: 500, body: "Error saving record" };
  }
};
