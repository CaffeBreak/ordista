import type { RESTPutAPIApplicationCommandsJSONBody } from "discord-api-types/v10";

import { REST } from "@discordjs/rest";
import { Routes } from "discord-api-types/v10";
import { z } from "zod";

import { invoiceSettingsCommand } from "../src/commands/invoice-settings/definition.ts";
import { invoiceCommand } from "../src/commands/invoice/definition.ts";
import { paymentMethodCommand } from "../src/commands/payment-method/definition.ts";

const commands: RESTPutAPIApplicationCommandsJSONBody = [
  invoiceCommand,
  invoiceSettingsCommand,
  paymentMethodCommand,
];

const environmentSchema = z.object({
  DISCORD_APPLICATION_ID: z.string().min(1),
  DISCORD_TOKEN: z.string().min(1),
});

const environment = environmentSchema.parse(process.env);

await new REST()
  .setToken(environment.DISCORD_TOKEN)
  .put(Routes.applicationCommands(environment.DISCORD_APPLICATION_ID), {
    body: commands,
  });

const commandNames = commands.map(({ name }) => name).join(", ");
console.log(`Registered global commands: ${commandNames}`);
