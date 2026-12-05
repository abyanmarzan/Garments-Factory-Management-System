import express from "express";
import jwt from "jsonwebtoken";
import con from "../utils/db.js";

const router = express.Router();

router.post("/adminlogin", (req, res) => {

    const sql = "SELECT * FROM users WHERE email = ? AND password = ?";

    con.query(sql, [req.body.email, req.body.password], (err, result) => {

        if (err) {
            return res.json({
                loginStatus: false,
                Error: "Query error"
            });
        }

        if (result.length > 0) {

            const email = result[0].email;

            const token = jwt.sign(
                { role: "users", email: email },
                "jwt_secret_key",
                { expiresIn: "1d" }
            );

            res.cookie("Token", token, {
                httpOnly: true,
                secure: false,
                sameSite: "lax",
                maxAge: 24 * 60 * 60 * 1000
            });

            return res.json({
                loginStatus: true,
                token: token
            });

        } else {

            return res.json({
                loginStatus: false,
                Error: "Wrong email or password"
            });

        }

    });

});

export { router as adminRouter };


