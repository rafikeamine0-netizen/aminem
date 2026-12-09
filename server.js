
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const OWNER_KEY = process.env.OWNER_KEY;

if (!OWNER_KEY) {
  console.error("Set OWNER_KEY environment variable before starting.");
  process.exit(1);
}

const DB = path.join(__dirname, "codes.json");

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB, "utf8"));
  } catch {
    return {};
  }
}

function writeDB(db) {
  fs.writeFileSync(DB, JSON.stringify(db, null, 2));
}

function send(res, status, data, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store"
  });

  res.end(
    type === "application/json"
      ? JSON.stringify(data)
      : data
  );
}

function body(req) {
  return new Promise((resolve, reject) => {
    let s = "";

    req.on("data", c => {
      s += c;

      if (s.length > 10000) {
        reject(new Error("Body too large"));
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(s || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
  });
}

function same(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));

  return x.length === y.length &&
    crypto.timingSafeEqual(x, y);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && url.pathname === "/") {
    return send(
      res,
      200,
      fs.readFileSync(
        path.join(__dirname, "index.html"),
        "utf8"
      ),
      "text/html; charset=utf-8"
    );
  }

  if (req.method !== "POST") {
    return send(res, 405, {
      error: "Method not allowed"
    });
  }

  try {
    const b = await body(req);

    if (url.pathname === "/api/owner-check") {
      return same(b.ownerKey, OWNER_KEY)
        ? send(res, 200, { ok: true })
        : send(res, 403, {
            error: "مفتاح المالك غير صحيح"
          });
    }

    if (url.pathname === "/api/create-code") {
      if (!same(b.ownerKey, OWNER_KEY)) {
        return send(res, 403, {
          error: "غير مسموح"
        });
      }

      const days = Number(b.days);

      if (![1, 7, 30, 90].includes(days)) {
        return send(res, 400, {
          error: "مدة غير صالحة"
        });
      }

      const code =
        "AMINE-" +
        crypto.randomBytes(6).toString("hex").toUpperCase();

      const db = readDB();

      db[code] = {
        days,
        createdAt: Date.now(),
        expiresAt: null,
        used: false
      };

      writeDB(db);

      return send(res, 200, { code, days });
    }

    if (url.pathname === "/api/activate") {
      const code = String(b.code || "")
        .trim()
        .toUpperCase();

      const db = readDB();
      const entry = db[code];

      if (!entry) {
        return send(res, 404, {
          error: "كود التفعيل غير صحيح"
        });
      }

      if (entry.used) {
        return send(res, 409, {
          error: "هذا الكود مستعمل من قبل"
        });
      }

      entry.used = true;
      entry.expiresAt =
        Date.now() + entry.days * 86400000;

      writeDB(db);

      return send(res, 200, {
        ok: true,
        expiresAt: entry.expiresAt
      });
    }

    return send(res, 404, {
      error: "Not found"
    });

  } catch (e) {
    return send(res, 400, {
      error: "تعذر معالجة الطلب"
    });
  }
});

server.listen(PORT, () => {
  console.log(
    `AMINE VIP activation server running on port ${PORT}`
  );
});
