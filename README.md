# GreenBasket — Backend API Server
       
## Overview 
 
This repository contains the REST API backend for **GreenBasket**, a smart grocery marketplace and delivery platform. Built with Node.js, Express, and MongoDB (Mongoose), it handles role-based authentication (Customer, Store Manager, and Admin), store and product management, persistent shopping carts, order lifecycles, SSLCommerz & Cash on Delivery (COD) payments, MongoDB aggregation analytics, and a live-catalogue-grounded Google Gemini AI Grocery Assistant.
 
## Tech Stack

* **Runtime & Framework:** Node.js, Express.js
* **Database & ODM:** MongoDB, Mongoose
* **Authentication & Security:** JWT (`httpOnly` cookies), `bcryptjs`, Google OAuth (`google-auth-library`), role-based middleware
* **Payments:** SSLCommerz (server-side validation & IPN/callbacks) + Cash on Delivery
* **AI Integration:** Google Gemini API (`gemini-flash-lite-latest`)
* **Email & Utilities:** `nodemailer`, `cors`, `cookie-parser`, `dotenv`

## Key Features

* **Role-Based Auth:** Custom JWT authentication stored in `httpOnly` cookies alongside Google OAuth ID token verification for `customer`, `manager`, and `admin` roles.
* **Store & Product APIs:** Full CRUD for store managers restricted to their assigned store, plus public shop filtering (search, category, store, price range, stock, discount, sorting, and server-side pagination).
* **Persistent Cart & Orders:** Real-time cart sync with server-side subtotal, discount, and per-store delivery fee calculations, order placement, customer cancellation, and manager status updates.
* **Payment Processing:** Checkout endpoint supporting both COD and SSLCommerz initialization with dedicated `/success`, `/fail`, `/cancel`, and `/ipn` callback handling (CORS-exempt for gateway callbacks).
* **Analytics Pipelines:** MongoDB aggregation pipelines serving live metrics for Customer, Store Manager, and Admin dashboards (order status counts, inventory health, and monthly revenue).
* **Admin Controls:** Manage store manager activation/deactivation and filter all payment transactions by status.
* **Gemini AI Grocery Assistant:** Context-aware grocery chat endpoint grounded in the live MongoDB product catalogue.

## API Route Groups

| Base Path | Description |
| --- | --- |
| `/api/health` | Server health check endpoint |
| `/api/auth` | Register, login, Google OAuth, logout, current user (`/me`), profile update |
| `/api/stores` | Public store listing & assigned manager store info update |
| `/api/products` | Product CRUD, categories, filtering, search, pagination, manager listings |
| `/api/cart` | Persistent cart fetch, add, update quantity, and remove item |
| `/api/orders` | Customer order history/cancel, manager incoming orders & status updates |
| `/api/payment` | Checkout (COD / SSLCommerz), status lookup, and gateway callbacks |
| `/api/analytics` | Role-specific dashboard metrics (`/customer`, `/manager`, `/admin`) |
| `/api/admin` | Store manager status toggles & filterable transaction logs |
| `/api/ai` | Gemini AI Grocery Assistant chat endpoint (`/chat`) |

## Environment Variables

Create a `.env` file in the root of `greenbasket-server`:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_strong_jwt_secret
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:5000

GOOGLE_CLIENT_ID=your_google_oauth_client_id

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-flash-lite-latest

SSLCOMMERZ_STORE_ID=your_sslcommerz_store_id
SSLCOMMERZ_STORE_PASSWD=your_sslcommerz_store_password
SSLCOMMERZ_IS_LIVE=false
```

> **Note:** For production deployments, set `CLIENT_URL` and `SERVER_URL` to your exact deployed URLs without trailing slashes. Multiple allowed frontend origins in `CLIENT_URL` can be separated by commas.

## Running Locally

```bash
npm install
node seed.js
npx nodemon server.js
```

## NPM Packages Used

* `express`
* `mongoose`
* `cors`
* `cookie-parser`
* `dotenv`
* `jsonwebtoken`
* `bcryptjs`
* `google-auth-library`
* `nodemailer`
* `nodemon` *(devDependency)*
