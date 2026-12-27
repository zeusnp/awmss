# Goliya Yard Ledger - Netlify deployment

Folder layout (keep exactly like this):

    goliya-netlify/
      package.json
      netlify.toml
      public/index.html
      netlify/functions/api.mjs

## 1. One-time setup on your computer
1. Install Node.js 18 or newer (https://nodejs.org, choose LTS).
2. Create a free account at https://github.com and at https://app.netlify.com (sign up with GitHub).

## 2. Put the project on GitHub
1. On GitHub click New repository, name it goliya-yard-ledger, keep it Private, create it.
2. Click "uploading an existing file", drag in ALL files and folders from goliya-netlify
   (package.json, netlify.toml, public, netlify), then Commit changes.

## 3. Create the Netlify site
1. Netlify: Add new site > Import an existing project > GitHub > pick goliya-yard-ledger.
2. Build settings are read from netlify.toml. Leave build command empty. Click Deploy.
   (The first deploy will not work until step 4 - that is expected.)

## 4. Set the two secrets (required)
Site configuration > Environment variables > Add a variable:
- SESSION_SECRET = a long random text, 32+ characters (for example mash the keyboard or use a password generator)
- ADMIN_USERNAME = the username you want for the first admin, for example: admin

Then Deploys > Trigger deploy > Deploy site.

## 5. First login
1. Open your site address (https://something.netlify.app).
2. Choose "Register a new account" and register with EXACTLY the ADMIN_USERNAME. This account becomes Admin automatically.
3. Settings tab: set your firm name and price schedule. Parties tab: add parties.
4. Staff register themselves. You approve them in the Users tab and choose Admin, Operator or Viewer.

## Roles (enforced by the server)
- Admin: everything, including settings, parties, users, deleting entries and payments.
- Operator: add/edit vehicles and payments, see all reports.
- Viewer: read only.

## Printing
Open a vehicle's Bill and press "Print bill (A4)". In the print dialog choose paper size A4, margins Default, scale 100%.
The bill is designed to fill one A4 portrait page. The party ledger prints on A4 landscape.

## Testing on your own computer (optional)
    npm install
    npx netlify dev
Create a file named .env in this folder containing:
    SESSION_SECRET=any-long-random-text-here
    ADMIN_USERNAME=admin
Then open http://localhost:8888

## Notes
- Data lives in Netlify Blobs (included with your Netlify site, no extra database). Dates stay as text yyyy/mm/dd (Nepali BS).
- Passwords are stored only as salted scrypt hashes. After 5 wrong attempts an account locks for 10 minutes.
- Forgot a password? An admin sets a new one in Users > Reset password.
- Back up regularly: there is no export yet.
