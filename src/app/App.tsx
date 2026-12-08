import { Provider } from "react-redux";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { DashboardPage } from "@pages/dashboard";
import { EditorPage, PlanShell, ProgressPage } from "@pages/plan";
import { store } from "@shared/api/privacy";

export default function App() {
  return (
    <Provider store={store}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/disbursements" element={<PlanShell />}>
            <Route index element={<EditorPage />} />
            <Route path=":id" element={<ProgressPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </Provider>
  );
}
