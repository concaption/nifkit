// PostgreSQL error codes (SQLSTATE), from Appendix A of the PostgreSQL 17 manual.
// "#" lines start a class: "#XX Class name". Other lines: "CODE condition_name".
const RAW = `#00 Successful Completion
00000 successful_completion
#01 Warning
01000 warning
0100C dynamic_result_sets_returned
01008 implicit_zero_bit_padding
01003 null_value_eliminated_in_set_function
01007 privilege_not_granted
01006 privilege_not_revoked
01004 string_data_right_truncation
01P01 deprecated_feature
#02 No Data
02000 no_data
02001 no_additional_dynamic_result_sets_returned
#03 SQL Statement Not Yet Complete
03000 sql_statement_not_yet_complete
#08 Connection Exception
08000 connection_exception
08003 connection_does_not_exist
08006 connection_failure
08001 sqlclient_unable_to_establish_sqlconnection
08004 sqlserver_rejected_establishment_of_sqlconnection
08007 transaction_resolution_unknown
08P01 protocol_violation
#09 Triggered Action Exception
09000 triggered_action_exception
#0A Feature Not Supported
0A000 feature_not_supported
#0B Invalid Transaction Initiation
0B000 invalid_transaction_initiation
#0F Locator Exception
0F000 locator_exception
0F001 invalid_locator_specification
#0L Invalid Grantor
0L000 invalid_grantor
0LP01 invalid_grant_operation
#0P Invalid Role Specification
0P000 invalid_role_specification
#0Z Diagnostics Exception
0Z000 diagnostics_exception
0Z002 stacked_diagnostics_accessed_without_active_handler
#20 Case Not Found
20000 case_not_found
#21 Cardinality Violation
21000 cardinality_violation
#22 Data Exception
22000 data_exception
2202E array_subscript_error
22021 character_not_in_repertoire
22008 datetime_field_overflow
22012 division_by_zero
22005 error_in_assignment
2200B escape_character_conflict
22022 indicator_overflow
22015 interval_field_overflow
2201E invalid_argument_for_logarithm
22014 invalid_argument_for_ntile_function
22016 invalid_argument_for_nth_value_function
2201F invalid_argument_for_power_function
2201G invalid_argument_for_width_bucket_function
22018 invalid_character_value_for_cast
22007 invalid_datetime_format
22019 invalid_escape_character
2200D invalid_escape_octet
22025 invalid_escape_sequence
22P06 nonstandard_use_of_escape_character
22010 invalid_indicator_parameter_value
22023 invalid_parameter_value
22013 invalid_preceding_or_following_size
2201B invalid_regular_expression
2201W invalid_row_count_in_limit_clause
2201X invalid_row_count_in_result_offset_clause
2202H invalid_tablesample_argument
2202G invalid_tablesample_repeat
22009 invalid_time_zone_displacement_value
2200C invalid_use_of_escape_character
2200G most_specific_type_mismatch
22004 null_value_not_allowed
22002 null_value_no_indicator_parameter
22003 numeric_value_out_of_range
2200H sequence_generator_limit_exceeded
22026 string_data_length_mismatch
22001 string_data_right_truncation
22011 substring_error
22027 trim_error
22024 unterminated_c_string
2200F zero_length_character_string
22P01 floating_point_exception
22P02 invalid_text_representation
22P03 invalid_binary_representation
22P04 bad_copy_file_format
22P05 untranslatable_character
2200L not_an_xml_document
2200M invalid_xml_document
2200N invalid_xml_content
2200S invalid_xml_comment
2200T invalid_xml_processing_instruction
22030 duplicate_json_object_key_value
22031 invalid_argument_for_sql_json_datetime_function
22032 invalid_json_text
22033 invalid_sql_json_subscript
22034 more_than_one_sql_json_item
22035 no_sql_json_item
22036 non_numeric_sql_json_item
22037 non_unique_keys_in_a_json_object
22038 singleton_sql_json_item_required
22039 sql_json_array_not_found
2203A sql_json_member_not_found
2203B sql_json_number_not_found
2203C sql_json_object_not_found
2203D too_many_json_array_elements
2203E too_many_json_object_members
2203F sql_json_scalar_required
2203G sql_json_item_cannot_be_cast_to_target_type
#23 Integrity Constraint Violation
23000 integrity_constraint_violation
23001 restrict_violation
23502 not_null_violation
23503 foreign_key_violation
23505 unique_violation
23514 check_violation
23P01 exclusion_violation
#24 Invalid Cursor State
24000 invalid_cursor_state
#25 Invalid Transaction State
25000 invalid_transaction_state
25001 active_sql_transaction
25002 branch_transaction_already_active
25008 held_cursor_requires_same_isolation_level
25003 inappropriate_access_mode_for_branch_transaction
25004 inappropriate_isolation_level_for_branch_transaction
25005 no_active_sql_transaction_for_branch_transaction
25006 read_only_sql_transaction
25007 schema_and_data_statement_mixing_not_supported
25P01 no_active_sql_transaction
25P02 in_failed_sql_transaction
25P03 idle_in_transaction_session_timeout
25P04 transaction_timeout
#26 Invalid SQL Statement Name
26000 invalid_sql_statement_name
#27 Triggered Data Change Violation
27000 triggered_data_change_violation
#28 Invalid Authorization Specification
28000 invalid_authorization_specification
28P01 invalid_password
#2B Dependent Privilege Descriptors Still Exist
2B000 dependent_privilege_descriptors_still_exist
2BP01 dependent_objects_still_exist
#2D Invalid Transaction Termination
2D000 invalid_transaction_termination
#2F SQL Routine Exception
2F000 sql_routine_exception
2F005 function_executed_no_return_statement
2F002 modifying_sql_data_not_permitted
2F003 prohibited_sql_statement_attempted
2F004 reading_sql_data_not_permitted
#34 Invalid Cursor Name
34000 invalid_cursor_name
#38 External Routine Exception
38000 external_routine_exception
38001 containing_sql_not_permitted
38002 modifying_sql_data_not_permitted
38003 prohibited_sql_statement_attempted
38004 reading_sql_data_not_permitted
#39 External Routine Invocation Exception
39000 external_routine_invocation_exception
39001 invalid_sqlstate_returned
39004 null_value_not_allowed
39P01 trigger_protocol_violated
39P02 srf_protocol_violated
39P03 event_trigger_protocol_violated
#3B Savepoint Exception
3B000 savepoint_exception
3B001 invalid_savepoint_specification
#3D Invalid Catalog Name
3D000 invalid_catalog_name
#3F Invalid Schema Name
3F000 invalid_schema_name
#40 Transaction Rollback
40000 transaction_rollback
40002 transaction_integrity_constraint_violation
40001 serialization_failure
40003 statement_completion_unknown
40P01 deadlock_detected
#42 Syntax Error or Access Rule Violation
42000 syntax_error_or_access_rule_violation
42601 syntax_error
42501 insufficient_privilege
42846 cannot_coerce
42803 grouping_error
42P20 windowing_error
42P19 invalid_recursion
42830 invalid_foreign_key
42602 invalid_name
42622 name_too_long
42939 reserved_name
42804 datatype_mismatch
42P18 indeterminate_datatype
42P21 collation_mismatch
42P22 indeterminate_collation
42809 wrong_object_type
428C9 generated_always
42703 undefined_column
42883 undefined_function
42P01 undefined_table
42P02 undefined_parameter
42704 undefined_object
42701 duplicate_column
42P03 duplicate_cursor
42P04 duplicate_database
42723 duplicate_function
42P05 duplicate_prepared_statement
42P06 duplicate_schema
42P07 duplicate_table
42712 duplicate_alias
42710 duplicate_object
42702 ambiguous_column
42725 ambiguous_function
42P08 ambiguous_parameter
42P09 ambiguous_alias
42P10 invalid_column_reference
42611 invalid_column_definition
42P11 invalid_cursor_definition
42P12 invalid_database_definition
42P13 invalid_function_definition
42P14 invalid_prepared_statement_definition
42P15 invalid_schema_definition
42P16 invalid_table_definition
42P17 invalid_object_definition
#44 WITH CHECK OPTION Violation
44000 with_check_option_violation
#53 Insufficient Resources
53000 insufficient_resources
53100 disk_full
53200 out_of_memory
53300 too_many_connections
53400 configuration_limit_exceeded
#54 Program Limit Exceeded
54000 program_limit_exceeded
54001 statement_too_complex
54011 too_many_columns
54023 too_many_arguments
#55 Object Not In Prerequisite State
55000 object_not_in_prerequisite_state
55006 object_in_use
55P02 cant_change_runtime_param
55P03 lock_not_available
55P04 unsafe_new_enum_value_usage
#57 Operator Intervention
57000 operator_intervention
57014 query_canceled
57P01 admin_shutdown
57P02 crash_shutdown
57P03 cannot_connect_now
57P04 database_dropped
57P05 idle_session_timeout
#58 System Error (errors external to PostgreSQL itself)
58000 system_error
58030 io_error
58P01 undefined_file
58P02 duplicate_file
58P03 file_name_too_long
#F0 Configuration File Error
F0000 config_file_error
F0001 lock_file_exists
#HV Foreign Data Wrapper Error (SQL/MED)
HV000 fdw_error
HV005 fdw_column_name_not_found
HV002 fdw_dynamic_parameter_value_needed
HV010 fdw_function_sequence_error
HV021 fdw_inconsistent_descriptor_information
HV024 fdw_invalid_attribute_value
HV007 fdw_invalid_column_name
HV008 fdw_invalid_column_number
HV004 fdw_invalid_data_type
HV006 fdw_invalid_data_type_descriptors
HV091 fdw_invalid_descriptor_field_identifier
HV00B fdw_invalid_handle
HV00C fdw_invalid_option_index
HV00D fdw_invalid_option_name
HV090 fdw_invalid_string_length_or_buffer_length
HV00A fdw_invalid_string_format
HV009 fdw_invalid_use_of_null_pointer
HV014 fdw_too_many_handles
HV001 fdw_out_of_memory
HV00P fdw_no_schemas
HV00J fdw_option_name_not_found
HV00K fdw_reply_handle
HV00Q fdw_schema_not_found
HV00R fdw_table_not_found
HV00L fdw_unable_to_create_execution
HV00M fdw_unable_to_create_reply
HV00N fdw_unable_to_establish_connection
#P0 PL/pgSQL Error
P0000 plpgsql_error
P0001 raise_exception
P0002 no_data_found
P0003 too_many_rows
P0004 assert_failure
#XX Internal Error
XX000 internal_error
XX001 data_corrupted
XX002 index_corrupted`;

// Plain-language meaning and fix for the codes people actually hit.
const NOTES: Record<string, [string, string]> = {
  "01P01": ["A feature you used still works but is planned for removal.", "Check the release notes and move to the replacement before upgrading."],
  "08000": ["The connection to the server failed or was dropped.", "Check the network, the server log and any pooler (PgBouncer) between the client and server."],
  "08001": ["The client could not open a connection.", "Check host, port, that the server is running and that listen_addresses and firewalls allow the client."],
  "08004": ["The server refused the connection.", "Check pg_hba.conf for a matching rule and the server log for the reason."],
  "08006": ["The connection broke during the session.", "Look for server restarts, out-of-memory kills, idle timeouts or network drops."],
  "08P01": ["The client and server disagree on the wire protocol.", "Usually a driver bug, a proxy that mangles traffic, or connecting with the wrong protocol (for example TLS to a plain port)."],
  "0A000": ["The statement uses something PostgreSQL or this context does not support.", "Rewrite the statement; the error message names the unsupported feature."],
  "21000": ["A subquery used as a single value returned more than one row.", "Add LIMIT 1, aggregate, or use IN / EXISTS instead of =."],
  "22001": ["A value is longer than the column allows (for example varchar(20)).", "Shorten the value or widen the column with ALTER TABLE ... TYPE varchar(n) or text."],
  "22003": ["A number is too large or too small for its type.", "Use a wider type (bigint, numeric) or check the calculation for overflow."],
  "22007": ["A date or time string does not match the expected format.", "Use ISO 8601 (YYYY-MM-DD HH:MM:SS) or to_timestamp() with an explicit format."],
  "22008": ["A date or time field is out of range, such as month 13.", "Check the value and the DateStyle setting (MDY vs DMY)."],
  "22012": ["The query divided by zero.", "Guard the divisor with NULLIF(divisor, 0) or a CASE expression."],
  "22021": ["A byte sequence is not valid in the database encoding.", "Fix the input encoding, or set client_encoding to match what the client sends."],
  "22023": ["A function or setting got an invalid argument value.", "Read the message for which parameter is wrong and check its allowed values."],
  "22P02": ["Text could not be converted to the target type, for example 'abc' into an integer or a bad UUID.", "Validate the input, or cast explicitly and handle bad values before inserting."],
  "22P04": ["COPY found data that does not match the expected format.", "Check delimiter, quoting, header and column count in the file."],
  "22P05": ["A character cannot be converted to the target encoding.", "Use UTF8 for the database, or remove the characters the target encoding lacks."],
  "23502": ["A NULL was written into a NOT NULL column.", "Provide a value, give the column a DEFAULT, or allow NULL if it is optional."],
  "23503": ["The row references a key that does not exist in the parent table, or a parent row is still referenced.", "Insert the parent first, delete children first, or use ON DELETE CASCADE / SET NULL."],
  "23505": ["The value already exists in a column with a unique index or primary key.", "Use INSERT ... ON CONFLICT, check before inserting, or reset a sequence that fell behind (setval)."],
  "23514": ["A row breaks a CHECK constraint.", "The message names the constraint; fix the value or the constraint definition."],
  "23P01": ["A row overlaps another row covered by an EXCLUDE constraint.", "Change the range or value so it no longer conflicts."],
  "25001": ["The command cannot run inside a transaction block (for example CREATE INDEX CONCURRENTLY or VACUUM).", "Run it outside BEGIN/COMMIT, or turn off autocommit wrapping in your tool."],
  "25006": ["A write was attempted in a read-only transaction or on a read replica.", "Send writes to the primary, or start the transaction READ WRITE."],
  "25P01": ["A transaction command was used with no transaction open.", "Remove the stray COMMIT / ROLLBACK / SAVEPOINT, or start a transaction first."],
  "25P02": ["An earlier statement in this transaction failed, so every later statement is rejected.", "ROLLBACK (or roll back to a savepoint) and retry. Find the first error, which is the real cause."],
  "25P03": ["The session sat idle inside an open transaction longer than idle_in_transaction_session_timeout.", "Commit promptly; check for code paths that open a transaction and wait."],
  "28000": ["Authentication failed for a reason other than the password, such as no pg_hba.conf entry.", "Add a matching pg_hba.conf line (host, database, user, method) and reload."],
  "28P01": ["The password is wrong, or the user has no password set for this method.", "Check the password and the auth method (scram-sha-256 vs md5) in pg_hba.conf."],
  "2BP01": ["Other objects depend on the one you are dropping.", "Drop the dependents first, or use DROP ... CASCADE after checking what it removes."],
  "3D000": ["The database name does not exist.", "Check spelling and case; list databases with \\l or SELECT datname FROM pg_database."],
  "3F000": ["The schema does not exist.", "Create the schema or fix the name and search_path."],
  "40001": ["A serializable or repeatable read transaction conflicted with a concurrent one.", "Retry the whole transaction. This is expected at those isolation levels."],
  "40P01": ["Two or more transactions were waiting on each other's locks; one was cancelled.", "Retry, and take locks in a consistent order across code paths."],
  "42501": ["The role lacks the privilege for this action.", "GRANT the needed privilege on the object (or schema USAGE), or run as the owner."],
  "42601": ["The SQL has a syntax error.", "Look at the character position in the message; common causes are missing commas, reserved words as names, and MySQL-style quoting."],
  "42602": ["A name is not valid.", "Quote the identifier or rename it."],
  "42622": ["An identifier is longer than 63 bytes and was truncated.", "Use shorter names; truncated names can collide."],
  "42701": ["A column name is listed twice.", "Remove or rename the duplicate column."],
  "42702": ["A column name exists in more than one joined table.", "Qualify it with the table name or alias, such as o.id."],
  "42703": ["The column does not exist.", "Check spelling and case. Mixed-case names created with quotes must be quoted every time."],
  "42704": ["A type, index, role or other object does not exist.", "Check the name, schema and search_path."],
  "42710": ["An object with that name already exists.", "Use IF NOT EXISTS, or drop or rename the old object."],
  "42712": ["The same table alias is used twice in one FROM clause.", "Give each table reference a unique alias."],
  "42723": ["A function with the same name and argument types already exists.", "Use CREATE OR REPLACE FUNCTION, or change the signature."],
  "42803": ["A selected column is neither in GROUP BY nor inside an aggregate.", "Add it to GROUP BY, wrap it in an aggregate, or group by the primary key."],
  "42804": ["An expression has the wrong data type for where it is used.", "Add an explicit cast (::type) or fix the column type."],
  "42809": ["The command is used on the wrong kind of object, such as a view where a table is needed.", "Check what kind of object the name refers to."],
  "42830": ["The foreign key does not match a unique or primary key on the referenced table.", "Reference a column set that has a unique constraint."],
  "42846": ["The value cannot be cast to that type.", "Use a supported conversion, or convert in steps (for example via text)."],
  "42883": ["No function or operator matches the name and argument types.", "Add explicit casts to the arguments, or install the extension that provides the function."],
  "42939": ["The name is reserved.", "Pick another name or quote it."],
  "42P01": ["The table or view does not exist.", "Check spelling, schema and search_path. Quoted mixed-case names must stay quoted."],
  "42P02": ["A $n parameter is referenced but was not supplied.", "Pass every parameter the prepared statement uses."],
  "42P04": ["The database already exists.", "Pick another name or drop the old database."],
  "42P06": ["The schema already exists.", "Use CREATE SCHEMA IF NOT EXISTS."],
  "42P07": ["The table, index, sequence or view already exists.", "Use IF NOT EXISTS, or drop or rename the old one."],
  "42P10": ["A column reference is invalid in this place, such as ON CONFLICT with no matching unique index.", "Make sure the ON CONFLICT columns match a unique index exactly."],
  "42P16": ["The table definition is invalid, such as two primary keys.", "Read the message for the conflicting part."],
  "42P18": ["PostgreSQL cannot work out a parameter's or literal's type.", "Add an explicit cast, such as $1::int."],
  "428C9": ["A value was written into a GENERATED ALWAYS column.", "Leave it out of the INSERT, or use OVERRIDING SYSTEM VALUE."],
  "53100": ["The disk is full.", "Free space or grow the volume; check WAL and temp files."],
  "53200": ["The server ran out of memory.", "Lower work_mem or the number of parallel workers, or add memory."],
  "53300": ["max_connections is reached.", "Use a connection pooler (PgBouncer), close idle connections, or raise max_connections."],
  "53400": ["A configured limit was exceeded, such as max_locks_per_transaction.", "Raise the named setting or reduce the work per transaction."],
  "54000": ["A built-in limit was exceeded, such as row size or index entry size.", "Shrink the data, or index a hash of a large value instead of the value."],
  "54001": ["The statement is too complex, often due to deep recursion or huge IN lists.", "Split the query, or use a temporary table or = ANY(array)."],
  "54011": ["More than 1,600 columns.", "Normalise the table or move sparse fields to jsonb."],
  "55000": ["The object is not in the right state for this command.", "Read the message, for example a sequence not yet called with nextval."],
  "55006": ["The object is in use by other sessions, such as dropping a database with connections.", "Disconnect the other sessions (pg_terminate_backend) or use DROP DATABASE ... WITH (FORCE)."],
  "55P03": ["A lock could not be taken, because of NOWAIT or lock_timeout.", "Retry later, or find the blocking session in pg_stat_activity / pg_locks."],
  "57014": ["The query was cancelled, by statement_timeout or by a user or admin.", "Speed up the query (check EXPLAIN) or raise statement_timeout for this job."],
  "57P01": ["The server is shutting down or the session was terminated by an admin.", "Reconnect; check whether pg_terminate_backend or a restart was run."],
  "57P03": ["The server is starting up, shutting down or in recovery and not accepting this connection.", "Wait and retry; check the server log."],
  "57P05": ["The session was idle longer than idle_session_timeout.", "Reconnect, or raise the timeout for this role."],
  "58P01": ["A file the server needs is missing.", "Check the data directory and the file named in the message."],
  "F0000": ["The configuration file has an error.", "Fix the line named in the server log and reload."],
  "P0001": ["Code raised an error with RAISE EXCEPTION.", "Read the message; it is custom text from a function or trigger."],
  "P0002": ["SELECT INTO STRICT found no row.", "Handle the empty case, or drop STRICT."],
  "P0003": ["SELECT INTO STRICT found more than one row.", "Narrow the WHERE clause or add LIMIT 1."],
  "P0004": ["An ASSERT in PL/pgSQL failed.", "Read the assertion message."],
  "XX000": ["An internal error, often a bug or corruption.", "Check the server log, update to the latest minor release, and report it if it repeats."],
  "XX001": ["Table data is corrupted.", "Restore from backup; investigate hardware and fsync settings."],
  "XX002": ["An index is corrupted.", "REINDEX the index named in the message."],
};

export type PgCode = { code: string; name: string; cls: string; meaning?: string; fix?: string };

export const PG_CLASSES: { value: string; label: string }[] = [];
export const PG_CODES: PgCode[] = [];

let current = "";
for (const line of RAW.split("\n")) {
  if (line.startsWith("#")) {
    current = line.slice(1, 3);
    PG_CLASSES.push({ value: current, label: `${current} ${line.slice(4)}` });
  } else {
    const [code, name] = line.split(" ");
    const n = NOTES[code];
    PG_CODES.push({ code, name, cls: current, meaning: n?.[0], fix: n?.[1] });
  }
}
