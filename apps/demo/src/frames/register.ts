import { mountAdminApp } from "@nextcupfree/admin/embed";
import { playRegister } from "./device.ts";
import { offerApp } from "./frame.ts";

playRegister();
offerApp(mountAdminApp);
