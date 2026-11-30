import dotenv from 'dotenv';

dotenv.config({ path: './.env' });

// Readable requires PORT and answers no other origin unless CORS_ORIGIN names it; VOLT listens on 8000
// and answers every origin, with credentials, unless they are set.
process.env.PORT ||= '8000';
process.env.CORS_ORIGIN ||= '*';
