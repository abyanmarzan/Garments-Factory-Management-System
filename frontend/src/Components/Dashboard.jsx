import "bootstrap-icons/font/bootstrap-icons.css";
import React from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";

const Dashboard = () => {
  const navigate = useNavigate();

  const handleLogout = () => {
    localStorage.removeItem("token");
    navigate("/");
  };

  return (
    <div className="container-fluid">
      <div className="row flex-nowrap">
        {/* Sidebar Navbar */}
        <div
          className="col-auto col-md-3 col-xl-2 px-sm-2 px-0 bg-dark"
          style={{
            height: "100vh",
            overflowY: "auto",
            overflowX: "hidden",
          }}
        >
          <div className="d-flex flex-column align-items-center align-items-sm-start px-3 pt-2 text-white">
            <Link
              to="/dashboard"
              className="d-flex align-items-center pb-3 mb-md-1 mt-md-3 me-md-auto text-white text-decoration-none"
            ></Link>

            <ul
              className="nav nav-pills flex-column mb-sm-auto mb-0 align-items-center align-items-sm-start"
              id="menu"
            >
              {/* Dashboard */}
              <li className="w-100">
                <Link
                  to="/dashboard"
                  className="nav-link text-white px-0 align-middle"
                >
                  <i className="fs-4 bi-speedometer2 ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">Dashboard</span>
                </Link>
              </li>

              {/* Production & Inventory Management */}
              <li className="w-100">
                <Link
                  to="/dashboard/production-inventory"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-box-seam ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    Production & Inventory Management
                  </span>
                </Link>
              </li>

              {/* Quality Control & Workforce Management */}
              <li className="w-100">
                <Link
                  to="/dashboard/quality-workforce"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-clipboard2-check ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    Quality Control & Workforce Management
                  </span>
                </Link>
              </li>

              {/* Machine Maintenance & Order Delivery Management */}
              <li className="w-100">
                <Link
                  to="/dashboard/machine-order"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-gear-wide-connected ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    Machine Maintenance & Order Delivery Management
                  </span>
                </Link>
              </li>

              {/* Cost, Supplier & Safety Management */}
              <li className="w-100">
                <Link
                  to="/dashboard/cost-supplier-safety"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-shield-check ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    Cost, Supplier & Safety Management
                  </span>
                </Link>
              </li>

              {/* Centralized Problem Reporting & Intelligent Decision Support */}
              <li className="w-100">
                <Link
                  to="/dashboard/problem-reporting"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-lightbulb ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    Centralized Problem Reporting & Intelligent Decision Support
                  </span>
                </Link>
              </li>

              {/* What-If Analysis & Performance Benchmarking */}
              <li className="w-100">
                <Link
                  to="/dashboard/what-if-analysis"
                  className="nav-link px-0 align-middle text-white"
                >
                  <i className="fs-4 bi-graph-up-arrow ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">
                    What-If Analysis & Performance Benchmarking
                  </span>
                </Link>
              </li>

              {/* Logout */}
              <li className="w-100" onClick={handleLogout}>
                <Link to="/" className="nav-link px-0 align-middle text-white">
                  <i className="fs-4 bi-power ms-2"></i>
                  <span className="ms-2 d-none d-sm-inline">Logout</span>
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Main Dashboard Content */}
        <div className="col p-0 m-0">
          <div className="p-2 d-flex justify-content-center shadow">
            <h4>Garments Factory Management System</h4>
          </div>
          <Outlet />
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
