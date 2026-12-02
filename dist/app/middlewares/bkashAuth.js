"use strict";
// export const verifyBkash = (req, res, next) => {
//   const allowedIP = process.env.BKASH_ALLOWED_IP.split(",");
//   const signature = req.headers["x-bkash-signature"];
//   const requestIP = req.ip.replace("::ffff:", "");
//   if (!allowedIP.includes(requestIP))
//     return res.status(403).json({ message: "Forbidden" });
//   if (signature !== process.env.BKASH_SECRET)
//     return res.status(401).json({ message: "Unauthorized" });
//   next();
// };
