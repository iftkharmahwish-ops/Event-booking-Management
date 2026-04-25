const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { MongoClient } = require("mongodb");

const root = __dirname;
const seedFile = path.join(root, "data", "seed.json");

loadEnvFile(path.join(root, ".env"));

const port = Number(process.env.PORT || 8080);
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB || "eventsphere";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const client = new MongoClient(mongoUri);
let db;
let usersCollection;
let eventsCollection;
let bookingsCollection;

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const fileContent = fs.readFileSync(filePath, "utf8");
  fileContent.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      return;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      return;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(message);
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function parseBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 1024 * 1024) {
        reject(createHttpError(413, "Payload too large."));
      }
    });

    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(createHttpError(400, "Invalid JSON payload."));
      }
    });

    request.on("error", reject);
  });
}

function hashPassword(password) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

function sanitizeUser(user) {
  if (!user) {
    return null;
  }

  const { _id, passwordHash, ...rest } = user;
  return rest;
}

function sanitizeEvent(event) {
  if (!event) {
    return null;
  }

  const { _id, ...rest } = event;
  return rest;
}

function sanitizeBooking(booking) {
  if (!booking) {
    return null;
  }

  const { _id, ...rest } = booking;
  return rest;
}

function matchRoute(pathname, pattern) {
  const pathParts = pathname.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);

  if (pathParts.length !== patternParts.length) {
    return null;
  }

  const params = {};

  for (let index = 0; index < patternParts.length; index += 1) {
    const patternPart = patternParts[index];
    const pathPart = pathParts[index];

    if (patternPart.startsWith(":")) {
      params[patternPart.slice(1)] = pathPart;
      continue;
    }

    if (patternPart !== pathPart) {
      return null;
    }
  }

  return params;
}

function serveStatic(response, pathname) {
  const requestPath = pathname === "/" ? "index.html" : pathname;
  const safePath = path.normalize(requestPath).replace(/^([/\\])+/, "");
  const filePath = path.join(root, safePath);

  if (!filePath.startsWith(root)) {
    sendText(response, 403, "403 Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendText(response, error.code === "ENOENT" ? 404 : 500, error.code === "ENOENT" ? "404 Not Found" : "500 Server Error");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, { "Content-Type": mimeTypes[extension] || "application/octet-stream" });
    response.end(content);
  });
}

async function getNextId(collection) {
  const lastItem = await collection.find().sort({ id: -1 }).limit(1).next();
  return (lastItem?.id || 0) + 1;
}

async function initializeDatabase() {
  await client.connect();
  db = client.db(dbName);
  usersCollection = db.collection("users");
  eventsCollection = db.collection("events");
  bookingsCollection = db.collection("bookings");

  await Promise.all([
    usersCollection.createIndex({ id: 1 }, { unique: true }),
    usersCollection.createIndex({ email: 1 }, { unique: true }),
    eventsCollection.createIndex({ id: 1 }, { unique: true }),
    bookingsCollection.createIndex({ id: 1 }, { unique: true }),
    bookingsCollection.createIndex({ reference: 1 }, { unique: true })
  ]);

  const hasUsers = await usersCollection.countDocuments();
  if (hasUsers > 0) {
    return;
  }

  const seed = JSON.parse(fs.readFileSync(seedFile, "utf8"));
  if (seed.users?.length) {
    await usersCollection.insertMany(seed.users);
  }
  if (seed.events?.length) {
    await eventsCollection.insertMany(seed.events);
  }
  if (seed.bookings?.length) {
    await bookingsCollection.insertMany(seed.bookings);
  }
}

async function handleApi(request, response, pathname) {
  if (request.method === "GET" && pathname === "/api/events") {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const scope = url.searchParams.get("scope");
    const query = scope === "all" ? {} : { status: "Approved" };
    const events = await eventsCollection.find(query).sort({ date: 1, time: 1 }).toArray();
    sendJson(response, 200, { events: events.map(sanitizeEvent) });
    return true;
  }

  const eventMatch = matchRoute(pathname, "/api/events/:id");
  if (request.method === "GET" && eventMatch) {
    const event = await eventsCollection.findOne({ id: Number(eventMatch.id) });
    if (!event) {
      sendJson(response, 404, { message: "Event not found." });
      return true;
    }

    sendJson(response, 200, { event: sanitizeEvent(event) });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/register") {
    const body = await parseBody(request);
    const { name, email, password, role } = body;

    if (!name || !email || !password || !role) {
      sendJson(response, 400, { message: "All registration fields are required." });
      return true;
    }

    const existingUser = await usersCollection.findOne({ email: String(email).toLowerCase() });
    if (existingUser) {
      sendJson(response, 409, { message: "An account with this email already exists." });
      return true;
    }

    const user = {
      id: await getNextId(usersCollection),
      name,
      email: String(email).toLowerCase(),
      passwordHash: hashPassword(password),
      role,
      status: "Active",
      createdAt: new Date().toISOString()
    };

    await usersCollection.insertOne(user);
    sendJson(response, 201, { message: "Registration successful.", user: sanitizeUser(user) });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/auth/login") {
    const body = await parseBody(request);
    const { email, password, role } = body;
    const user = await usersCollection.findOne({ email: String(email).toLowerCase() });

    if (!user || user.passwordHash !== hashPassword(password)) {
      sendJson(response, 401, { message: "Invalid email or password." });
      return true;
    }

    if (role && user.role !== role) {
      sendJson(response, 403, { message: "Selected role does not match this account." });
      return true;
    }

    if (user.status !== "Active") {
      sendJson(response, 403, { message: "This account is currently blocked." });
      return true;
    }

    sendJson(response, 200, { message: "Login successful.", user: sanitizeUser(user) });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/bookings") {
    const body = await parseBody(request);
    const { eventId, name, email, ticketType, quantity } = body;

    if (!name || !email || !ticketType || !quantity) {
      sendJson(response, 400, { message: "All booking fields are required." });
      return true;
    }

    const event = await eventsCollection.findOne({ id: Number(eventId) });
    if (!event || event.status !== "Approved") {
      sendJson(response, 404, { message: "This event is not available for booking." });
      return true;
    }

    const ticketQuantity = Number(quantity);
    const booking = {
      id: await getNextId(bookingsCollection),
      eventId: event.id,
      attendeeName: name,
      attendeeEmail: String(email).toLowerCase(),
      ticketType,
      quantity: ticketQuantity,
      reference: `EV-${event.id}-${Date.now().toString().slice(-6)}`,
      status: "Confirmed",
      createdAt: new Date().toISOString()
    };

    await bookingsCollection.insertOne(booking);
    await eventsCollection.updateOne({ id: event.id }, { $inc: { bookings: ticketQuantity } });
    const updatedEvent = await eventsCollection.findOne({ id: event.id });

    sendJson(response, 201, {
      message: "Booking confirmed.",
      booking: sanitizeBooking(booking),
      event: sanitizeEvent(updatedEvent)
    });
    return true;
  }

  if (request.method === "GET" && pathname === "/api/organizer/dashboard") {
    const events = await eventsCollection.find().sort({ createdAt: -1 }).toArray();
    const stats = events.reduce((accumulator, event) => {
      accumulator.totalEvents += 1;
      accumulator.totalBookings += event.bookings;
      accumulator.totalRevenue += event.bookings * event.price;
      return accumulator;
    }, { totalEvents: 0, totalBookings: 0, totalRevenue: 0 });

    sendJson(response, 200, {
      stats,
      events: events.map(sanitizeEvent)
    });
    return true;
  }

  if (request.method === "POST" && pathname === "/api/organizer/events") {
    const body = await parseBody(request);
    const { title, category, date, time, venue, price, description } = body;

    if (!title || !category || !date || !time || !venue || price === undefined || !description) {
      sendJson(response, 400, { message: "All event fields are required." });
      return true;
    }

    const event = {
      id: await getNextId(eventsCollection),
      title,
      category,
      date,
      time,
      venue,
      price: Number(price),
      description,
      bookings: 0,
      status: "Approved",
      createdBy: 2,
      createdAt: new Date().toISOString()
    };

    await eventsCollection.insertOne(event);
    sendJson(response, 201, { message: "Event created successfully.", event: sanitizeEvent(event) });
    return true;
  }

  const organizerEventMatch = matchRoute(pathname, "/api/organizer/events/:id");
  if (request.method === "PUT" && organizerEventMatch) {
    const body = await parseBody(request);
    const eventId = Number(organizerEventMatch.id);
    const currentEvent = await eventsCollection.findOne({ id: eventId });

    if (!currentEvent) {
      sendJson(response, 404, { message: "Event not found." });
      return true;
    }

    await eventsCollection.updateOne(
      { id: eventId },
      {
        $set: {
          title: body.title,
          category: body.category,
          date: body.date,
          time: body.time,
          venue: body.venue,
          price: Number(body.price),
          description: body.description
        }
      }
    );

    const updatedEvent = await eventsCollection.findOne({ id: eventId });
    sendJson(response, 200, { message: "Event updated successfully.", event: sanitizeEvent(updatedEvent) });
    return true;
  }

  if (request.method === "GET" && pathname === "/api/admin/overview") {
    const [users, events, bookings] = await Promise.all([
      usersCollection.find().sort({ createdAt: 1 }).toArray(),
      eventsCollection.find().sort({ createdAt: 1 }).toArray(),
      bookingsCollection.find().sort({ createdAt: 1 }).toArray()
    ]);

    const stats = {
      totalUsers: users.length,
      activeEvents: events.filter((event) => event.status !== "Disabled").length,
      totalBookings: events.reduce((sum, event) => sum + event.bookings, 0)
    };

    sendJson(response, 200, {
      stats,
      users: users.map(sanitizeUser),
      events: events.map(sanitizeEvent),
      bookings: bookings.map(sanitizeBooking)
    });
    return true;
  }

  const adminUserMatch = matchRoute(pathname, "/api/admin/users/:id/status");
  if (request.method === "PATCH" && adminUserMatch) {
    const body = await parseBody(request);
    const userId = Number(adminUserMatch.id);
    const user = await usersCollection.findOne({ id: userId });

    if (!user) {
      sendJson(response, 404, { message: "User not found." });
      return true;
    }

    const status = body.status === "Blocked" ? "Blocked" : "Active";
    await usersCollection.updateOne({ id: userId }, { $set: { status } });
    const updatedUser = await usersCollection.findOne({ id: userId });
    sendJson(response, 200, { message: "User status updated.", user: sanitizeUser(updatedUser) });
    return true;
  }

  const adminEventMatch = matchRoute(pathname, "/api/admin/events/:id/status");
  if (request.method === "PATCH" && adminEventMatch) {
    const body = await parseBody(request);
    const eventId = Number(adminEventMatch.id);
    const event = await eventsCollection.findOne({ id: eventId });

    if (!event) {
      sendJson(response, 404, { message: "Event not found." });
      return true;
    }

    const status = body.status === "Disabled" ? "Disabled" : "Approved";
    await eventsCollection.updateOne({ id: eventId }, { $set: { status } });
    const updatedEvent = await eventsCollection.findOne({ id: eventId });
    sendJson(response, 200, { message: "Event status updated.", event: sanitizeEvent(updatedEvent) });
    return true;
  }

  return false;
}

const server = http.createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host}`);
  const pathname = url.pathname;

  try {
    if (pathname.startsWith("/api/")) {
      const handled = await handleApi(request, response, pathname);
      if (!handled) {
        sendJson(response, 404, { message: "API route not found." });
      }
      return;
    }

    serveStatic(response, pathname);
  } catch (error) {
    sendJson(response, error.statusCode || 500, { message: error.message || "Server error." });
  }
});

initializeDatabase()
  .then(() => {
    server.listen(port, () => {
      console.log(`EventSphere app running at http://127.0.0.1:${port}`);
      console.log(`MongoDB connected at ${mongoUri}/${dbName}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  });
