import ProfitReport from "../components/ProfitReport";

// The Income Statement page: everything is in components/ProfitReport.jsx.

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";

export default function ProfitLoss({ storeId, ordersStore, cfUrl = CF_URL }) {
  return <div className="pf-page"><ProfitReport key={storeId} storeId={storeId} storeName={ordersStore?.store_name || "store"} cfUrl={cfUrl} /></div>;
}
