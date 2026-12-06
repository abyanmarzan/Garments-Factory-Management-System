import "bootstrap/dist/css/bootstrap.min.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./App.css";

import Dashboard from "./Components/Dashboard.jsx";
import Home from "./Components/Home.jsx";
import Login from "./Components/Login.jsx";
import ProductionInventory from "./Components/ProductionInventory.jsx";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Redirect to Login */}
        <Route path="/" element={<Navigate to="/adminlogin" />} />

        {/* Login Page */}
        <Route path="/adminlogin" element={<Login />} />

        {/* Dashboard Parent Route */}
        <Route path="/dashboard" element={<Dashboard />}>
          {/* Default Home Page */}
          <Route index element={<Home />} />

          {/* Production & Inventory Management */}
          <Route
            path="production-inventory"
            element={<ProductionInventory />}
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
