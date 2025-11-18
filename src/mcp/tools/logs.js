import { z } from "zod";
import { Log } from "../../models/index.js";

const allowedFields = [
	"partition_key",
	"row_key",
	"timestamp",
	"event_type",
	"value",
	"metric_name",
	"description",
	"server_name",
	"client_name",
	"anomaly",
	"status",
	"importance",
];

// Exportamos UN OBJETO que representa la tool
export const queryLogsTool = {
	name: "query_logs",
	config: {
		title: "Query Logs",
		description:
			"Consulta segura sobre la tabla logs.\n" +
			"- El campo 'anomaly' indica si un registro es anómalo (1) o no (0). Cuando el usuario pregunte por 'anomalías', " +
			"debes filtrar normalmente con where: { anomaly: 1 } y NO contar registros con anomaly = 0.\n" +
			"- El campo 'metric_name' representa el tipo de log/métrica. Algunos ejemplos de métricas disponibles son: " +
			"Attepts_Number_Batch, Batch_file_in_Check2_FTP_failed_connect, FILES_NOT_FOUND, FTP_Batch_Time, PROCESS_Time, etc.\n" +
			"- Existen diferentes categorías de métricas según su criticidad:\n" +
			"  * CRÍTICAS (grupo 'critica'): Batch_file_in_Check2_FTP_failed_connect, Batch_file_in_Check3_FTP_426, " +
			"Batch_file_in_Check4_FTP_451, Batch_file_in_Check5_FTP_452, Batch_file_in_Check6_FTP_552, Batch_file_in_Check7_FTP_TCP_IP, " +
			"COMPLETE_file_in_Check2_FTP_failed_connect, COMPLETE_file_in_Check3_FTP_426, COMPLETE_file_in_Check4_FTP_451, " +
			"COMPLETE_file_in_Check5_FTP_452, COMPLETE_file_in_Check6_FTP_552, COMPLETE_file_in_Check7_FTP_TCP_IP, " +
			"EOP_file_in_Check2_FTP_failed_connect, EOP_file_in_Check3_FTP_426, EOP_file_in_Check4_FTP_451, " +
			"EOP_file_in_Check5_FTP_452, EOP_file_in_Check6_FTP_552, EOP_file_in_Check7_FTP_TCP_IP, FILES_NOT_FOUND.\n" +
			"  * IMPORTANTES (grupo 'importante'): FTP_Batch_Time, FTP_CMPLT_Time, FTP_EOP_Time, Merge_Batch_Time, " +
			"Merge_CMPLT_Time, Merge_EOP_Time, PROCESS_Time.\n" +
			"  * MEDIAS (grupo 'media'): Attepts_Number_Batch, Attepts_Number_COMPLETE, Attepts_Number_EOP, Batch File Size, " +
			"Batch_File_Size, COMPLETE_File_Size, EOP_File_Size, FTP_BATCH_File_Size, FTP_COMPLETE_File_Size, FTP_EOP_File_Size, " +
			"File size batch.\n" +
			"  * OPERATIVAS (grupo 'operativa'): Finished_moving_Batch_files_to_history, Finished_moving_COMPLETE_files_to_history, " +
			"Finished_moving_EOP_files_to_history, Merge_Batch_File, Merge_COMPLETE_File, Merge_EOP_File, PROCESS_COMPLETE, Prueba.\n" +
			"- Cuando el usuario pregunte por métricas o logs 'críticos', 'importantes', 'medios' o 'operativos/operativos', debes " +
			"interpretar esa categoría y construir filtros usando el campo 'metric_name' con la lista de métricas de ese grupo. " +
			"Por ejemplo: para métricas críticas, usa metric_name en [lista_de_métricas_críticas].\n" +
			"- Cuando el usuario pregunte por logs 'de hoy', 'de ayer' o 'entre dos fechas', debes interpretar esa fecha y filtrar " +
			"usando únicamente el campo 'timestamp' (por ejemplo, un rango entre inicio y fin de día o cuantos registros hay por año, mes, dia, etc.)\n" +
			"- Si el usuario pregunta, por ejemplo, '¿cuántas métricas críticas tienen anomalías?', debes construir filtros combinando " +
			"where: { anomaly: 1, metric_name: [lista_de_métricas_críticas] } usando el campo 'metric_name'.",
		inputSchema: {
			where: z.record(z.any()).optional(),
			limit: z.number().default(20),
			orderBy: z.object({
				field: z.string().optional(),
				direction: z.string().optional()
			}).optional()
		},
		outputSchema: z.object({
			logs: z.array(z.any())
		})

	},

	handler: async ({ where = {}, limit, orderBy = {} }) => {
		// Validación de campos
		for (const key of Object.keys(where)) {
			if (!allowedFields.includes(key)) {
				throw new Error(`Campo no permitido en filtro: ${key}`);
			}
		}

		// Orden
		let order = undefined;
		if (orderBy.field) {
			if (!allowedFields.includes(orderBy.field)) {
				throw new Error(`Campo de orden no permitido: ${orderBy.field}`);
			}
			const direction = orderBy.direction?.toUpperCase() === "ASC" ? "ASC" : "DESC";
			order = [[orderBy.field, direction]];
		}

		// Query
		const logs = await Log.findAll({
			where,
			limit,
			order
		});

		const output = { logs };

		return {
			content: [
				{
					type: "output_text",
					text: JSON.stringify(output, null, 2)
				}
			],
			structuredContent: output
		};


	}
};
