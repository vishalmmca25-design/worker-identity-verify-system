import { BrowserRouter, Routes, Route } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import GatePage from "./pages/GatePage";
import RosterPage from "./pages/RosterPage";
import LogPage from "./pages/LogPage";
import AttendancePage from "./pages/AttendancePage";

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex h-screen w-screen overflow-hidden bg-graphite-950">
        <Sidebar />
        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<GatePage />} />
            <Route path="/roster" element={<RosterPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/log" element={<LogPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
