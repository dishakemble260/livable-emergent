import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import AppShell, { OwnerOnly } from "@/components/AppShell";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Billing from "@/pages/Billing";
import Companies from "@/pages/Companies";
import Landing from "@/pages/Landing";
import SubscriptionReceipt from "@/pages/SubscriptionReceipt";
import Customers from "@/pages/Customers";
import SuperAdmin from "@/pages/SuperAdmin";
import DailyClosing from "@/pages/DailyClosing";
import GstReport from "@/pages/GstReport";
import PurchaseOrders from "@/pages/PurchaseOrders";
import Expenses from "@/pages/Expenses";
import ImportExcel from "@/pages/ImportExcel";
import Insights from "@/pages/Insights";
import Login from "@/pages/Login";
import Manufacturing from "@/pages/Manufacturing";
import OrderBill from "@/pages/OrderBill";
import OrderForm from "@/pages/OrderForm";
import Orders from "@/pages/Orders";
import Reports from "@/pages/Reports";
import Sales from "@/pages/Sales";
import ScanBill from "@/pages/ScanBill";
import Services from "@/pages/Services";
import WallpaperCalc from "@/pages/WallpaperCalc";
import SettingsPage from "@/pages/SettingsPage";
import StockPage from "@/pages/StockPage";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<Login mode="sign-in" />} />
        <Route path="/sign-up/*" element={<Login mode="sign-up" />} />
        <Route path="/login" element={<Navigate to="/sign-in" replace />} />
        <Route path="/welcome" element={<Landing />} />
        <Route element={<><AppShell /><Toaster richColors /></>}>
          <Route path="/companies" element={<Companies />} />
          <Route path="/superadmin" element={<SuperAdmin />} />
          <Route path="/billing" element={<Billing />} />
          <Route path="/billing/receipt/:id" element={<SubscriptionReceipt />} />
          {/* owner + staff */}
          <Route path="/" element={<StockPage />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/services" element={<Services />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/new" element={<OrderForm />} />
          <Route path="/orders/:id" element={<OrderBill />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/daily" element={<DailyClosing />} />
          <Route path="/wallpaper-calc" element={<WallpaperCalc />} />
          {/* owner only */}
          <Route element={<OwnerOnly />}>
            <Route path="/scan" element={<ScanBill />} />
            <Route path="/import" element={<ImportExcel />} />
            <Route path="/purchase-orders" element={<PurchaseOrders />} />
            <Route path="/manufacturing" element={<Manufacturing />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/gst" element={<GstReport />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ClerkAuthProvider>
  );
}
