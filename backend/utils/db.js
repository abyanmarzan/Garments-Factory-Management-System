import mysql from "mysql";

const con = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "garments-factory-management-system",
});

con.connect(function (err) {
    if (err) {
        console.log("Database Connection Error:", err);
    } else {
        console.log("Database Connected Successfully");
    }
});

export default con;