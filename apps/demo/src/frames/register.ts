import { mountAdminApp } from "@nextcupfree/admin/embed";
import { hideSystemDialogs } from "./device.ts";
import { offerApp } from "./frame.ts";

hideSystemDialogs();
offerApp(mountAdminApp);
