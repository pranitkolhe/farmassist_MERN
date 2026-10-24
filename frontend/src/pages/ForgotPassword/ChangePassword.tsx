import React, { useState } from "react";
import { useIonRouter } from "@ionic/react";
import API, { apiError } from "../../services/api";
import { saveSession } from "../../utils/auth";
import "../Login/Login.css";

const ChangePassword: React.FC = () => {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const router = useIonRouter();

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newPassword || !confirmPassword) {
      setError("All fields are required");
      return;
    }

    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    try {
      setLoading(true);
      const res = await API.post<{ token: string; user: { _id: string; name: string }; profileCompleted: boolean }>(
        "/auth/change-password",
        { newPassword }
      );
      saveSession(res.data.token, res.data.user);
      router.push(res.data.profileCompleted ? "/home" : "/profile?setup=1", "forward", "replace");
    } catch (err) {
      setError(apiError(err, "Error updating password"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="logo-section">
          <div className="logo-circle">
            <span className="logo-icon">🌾</span>
          </div>
          <h1 className="app-title">FarmAssist</h1>
          <p className="app-subtitle">Change Password</p>
        </div>

        <div className="welcome-section">
          <h2 className="welcome-title">Set a new password</h2>
          <p className="welcome-subtitle">You logged in with a temporary password. Choose a new one to continue.</p>
        </div>

        <form className="login-form" onSubmit={handleChange}>
          {error && <div className="error-message">{error}</div>}

          <div className="form-group">
            <label className="form-label">New Password</label>
            <input
              type="password"
              className="form-input"
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Confirm Password</label>
            <input
              type="password"
              className="form-input"
              placeholder="Re-enter password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? "Updating…" : "Update Password"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ChangePassword;