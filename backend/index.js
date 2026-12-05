
import cors from "cors";
import express from "express";
import { adminRouter } from "./Routes/AdminRoute.js";

const app = express();

app.use(cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST", "PUT"],
    credentials: true
}));

app.use(express.json());

app.use("/auth", adminRouter);

app.get("/", (req, res) => {
    res.send("Backend is working successfully");
});

app.listen(3000, () => {
    console.log("Server is running on port 3000");
});
