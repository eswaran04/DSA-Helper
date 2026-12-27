// Prints fresh values for the settings the app needs. Run once and keep the output private.
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const hex = () => randomBytes(32).toString("hex");
const keys = generateVAPIDKeys();
console.log(`SESSION_SECRET=${hex()}
CRON_SECRET=${hex()}
VAPID_PUBLIC_KEY=${keys.publicKey}
VAPID_PRIVATE_KEY=${keys.privateKey}`);
