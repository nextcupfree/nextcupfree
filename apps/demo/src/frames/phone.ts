import { mountGuestApp } from "@nextcupfree/client/embed";
import { playAndroidPhone } from "./device.ts";
import { offerApp } from "./frame.ts";

playAndroidPhone();
offerApp(mountGuestApp);
