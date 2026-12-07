import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/geist/wght.css";
import { FanoutApp } from "@/ui/fanout-app";
import { extensionClient } from "./client";
import "./sidepanel.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<FanoutApp client={extensionClient} />);
