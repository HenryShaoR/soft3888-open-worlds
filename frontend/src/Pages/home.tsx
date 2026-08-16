import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function HomePage() {
  const [userId, setUserId] = useState<number | string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchUser = async () => {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

      try {
        const response = await fetch(`${API_URL}/me`, {
          method: "GET",
          credentials: "include",
        });

        if (response.status === 401) {
          navigate("/login");
          return;
        }

        if (response.ok) {
          const data = await response.json();
          setUserId(data.user_id);
        }
      } catch (error) {
        console.error("Failed to fetch session user:", error);
      }
    };

    fetchUser();
  }, [navigate]);

  return (
    <span>
      {userId !== null ? `User ID: ${userId}` : "Loading..."}
    </span>
  );
}