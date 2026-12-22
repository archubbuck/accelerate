#!/usr/bin/env node
import { printWorkflowResult, workflowCommand } from './workflow-command.mjs';

process.exitCode = printWorkflowResult(await workflowCommand(process.argv.slice(2)));
