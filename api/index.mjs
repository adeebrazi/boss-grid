// Vercel Serverless Function entrypoint for all /api/* routes (shares logic & MongoDB pool with local server).
import { handleApiRequest } from '../server/index.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  await handleApiRequest(req, res);
}
