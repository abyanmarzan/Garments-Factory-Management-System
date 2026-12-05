import axios from "axios";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./style.css";

const Login = () => {
  const [values, setValue] = useState({
    email: "",
    password: "",
  });
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const handleSubmit = (event) => {
    event.preventDefault();

    axios
      .post("http://localhost:3000/auth/adminlogin", values, {
        withCredentials: true,
      })
      .then((result) => {
        if (result.data.loginStatus) {
          navigate("/dashboard");
        } else {
          setError(result.data.Error);
        }
      })
      .catch((err) => {
        console.log("Login Error:", err);

        if (err.response) {
          console.log("Server Response:", err.response.data);
          alert("Server Error: " + JSON.stringify(err.response.data));
        } else {
          alert(
            "Cannot connect to backend. Check whether your server is running on port 3000."
          );
        }
      });
  };

  return (
    <div className="d-flex justify-content-center align-items-center vh-100 loginPage">
      <div className="p-4 rounded w-25 border loginForm">
        <h2 className="text-center mb-4">Login Page</h2>

        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label htmlFor="email" className="form-label">
              <strong>Email:</strong>
            </label>

            <input
              id="email"
              type="email"
              name="email"
              autoComplete="off"
              placeholder="Enter Email"
              onChange={(e) => setValue({ ...values, email: e.target.value })}
              className="form-control rounded-0"
              required
            />
          </div>

          <div className="mb-3">
            <label htmlFor="password" className="form-label">
              <strong>Password:</strong>
            </label>

            <input
              id="password"
              type="password"
              name="password"
              autoComplete="off"
              placeholder="Enter Password"
              onChange={(e) =>
                setValue({ ...values, password: e.target.value })
              }
              className="form-control rounded-0"
              required
            />
          </div>

          <button type="submit" className="btn btn-success w-100 rounded-0">
            Login
          </button>
          <div className="text-warning">{error && error}</div>

          <div className="mb-1">
            <input type="checkbox" name="tick" id="tick" />
            <label htmlFor="tick">You agree to the Terms & Conditions</label>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Login;
