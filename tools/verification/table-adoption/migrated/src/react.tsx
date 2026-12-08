import { createRoot } from "react-dom/client";
import { WorkItemsTable } from "./work-items-table.js";

function MyWork() { return <WorkItemsTable view="my-work" />; }
function TeamQueue() { return <WorkItemsTable view="team-queue" />; }

const view = location.pathname.endsWith("/team-queue") ? <TeamQueue /> : <MyWork />;
createRoot(document.getElementById("app")!).render(view);
