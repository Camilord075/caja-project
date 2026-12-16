
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ajustes": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string | null,"id": boolean,"permitir_aumento": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"id"?: boolean,"permitir_aumento"?: boolean
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"id"?: boolean,"permitir_aumento"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "ajustes_actualizado_por_fkey"
      columns: ["actualizado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"auditoria": {
                  Row: {
                    "accion": string,"creado_en": string,"detalle": NonNullable<Json>,"entidad": string,"entidad_id": string | null,"id": string,"usuario_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accion": string,"creado_en"?: string,"detalle"?: NonNullable<Json>,"entidad": string,"entidad_id"?: string | null,"id"?: string,"usuario_id"?: string | null
                  }
                  Update: {
                    "accion"?: string,"creado_en"?: string,"detalle"?: NonNullable<Json>,"entidad"?: string,"entidad_id"?: string | null,"id"?: string,"usuario_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "auditoria_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"inventario_movimientos": {
                  Row: {
                    "cantidad": number,"creado_en": string,"existencias_despues": number,"id": number,"nota": string | null,"producto_id": string,"tipo": Database["public"]['Enums']["tipo_mov_inventario"],"usuario_id": string,"venta_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cantidad": number,"creado_en"?: string,"existencias_despues": number,"id"?: never,"nota"?: string | null,"producto_id": string,"tipo": Database["public"]['Enums']["tipo_mov_inventario"],"usuario_id": string,"venta_id"?: string | null
                  }
                  Update: {
                    "cantidad"?: number,"creado_en"?: string,"existencias_despues"?: number,"id"?: never,"nota"?: string | null,"producto_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_mov_inventario"],"usuario_id"?: string,"venta_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventario_movimientos_producto_id_fkey"
      columns: ["producto_id"]
isOneToOne: false
      referencedRelation: "productos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventario_movimientos_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventario_movimientos_venta_id_fkey"
      columns: ["venta_id"]
isOneToOne: false
      referencedRelation: "ventas"
      referencedColumns: ["id"]
    }
                  ]
                },"movimientos": {
                  Row: {
                    "concepto": string,"creado_en": string,"estado": Database["public"]['Enums']["estado_movimiento"],"id": string,"metodo": Database["public"]['Enums']["metodo_pago"],"monto": number,"motivo_rechazo": string | null,"registrado_por": string,"revisado_en": string | null,"revisado_por": string | null,"soporte_path": string | null,"tipo": Database["public"]['Enums']["tipo_movimiento"],"turno_id": string,"venta_devuelta_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "concepto": string,"creado_en"?: string,"estado": Database["public"]['Enums']["estado_movimiento"],"id"?: string,"metodo": Database["public"]['Enums']["metodo_pago"],"monto": number,"motivo_rechazo"?: string | null,"registrado_por": string,"revisado_en"?: string | null,"revisado_por"?: string | null,"soporte_path"?: string | null,"tipo": Database["public"]['Enums']["tipo_movimiento"],"turno_id": string,"venta_devuelta_id"?: string | null
                  }
                  Update: {
                    "concepto"?: string,"creado_en"?: string,"estado"?: Database["public"]['Enums']["estado_movimiento"],"id"?: string,"metodo"?: Database["public"]['Enums']["metodo_pago"],"monto"?: number,"motivo_rechazo"?: string | null,"registrado_por"?: string,"revisado_en"?: string | null,"revisado_por"?: string | null,"soporte_path"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_movimiento"],"turno_id"?: string,"venta_devuelta_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "movimientos_registrado_por_fkey"
      columns: ["registrado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_revisado_por_fkey"
      columns: ["revisado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_turno_id_fkey"
      columns: ["turno_id"]
isOneToOne: false
      referencedRelation: "turnos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_venta_devuelta_id_fkey"
      columns: ["venta_devuelta_id"]
isOneToOne: false
      referencedRelation: "ventas"
      referencedColumns: ["id"]
    }
                  ]
                },"notificaciones": {
                  Row: {
                    "creada_en": string,"cuerpo": string,"destinatario_id": string,"id": string,"leida_en": string | null,"movimiento_id": string | null,"origen_id": string,"push_enviado_en": string | null,"resuelta_en": string | null,"resuelta_por": string | null,"resultado": string | null,"tipo": string,"titulo": string,"venta_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "creada_en"?: string,"cuerpo": string,"destinatario_id": string,"id"?: string,"leida_en"?: string | null,"movimiento_id"?: string | null,"origen_id": string,"push_enviado_en"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"resultado"?: string | null,"tipo": string,"titulo": string,"venta_id"?: string | null
                  }
                  Update: {
                    "creada_en"?: string,"cuerpo"?: string,"destinatario_id"?: string,"id"?: string,"leida_en"?: string | null,"movimiento_id"?: string | null,"origen_id"?: string,"push_enviado_en"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"resultado"?: string | null,"tipo"?: string,"titulo"?: string,"venta_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notificaciones_destinatario_id_fkey"
      columns: ["destinatario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_movimiento_id_fkey"
      columns: ["movimiento_id"]
isOneToOne: false
      referencedRelation: "movimientos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_origen_id_fkey"
      columns: ["origen_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_resuelta_por_fkey"
      columns: ["resuelta_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_venta_id_fkey"
      columns: ["venta_id"]
isOneToOne: false
      referencedRelation: "ventas"
      referencedColumns: ["id"]
    }
                  ]
                },"pagos": {
                  Row: {
                    "id": string,"metodo": Database["public"]['Enums']["metodo_pago"],"monto": number,"referencia": string | null,"subtipo": Database["public"]['Enums']["subtipo_transferencia"] | null,"venta_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"metodo": Database["public"]['Enums']["metodo_pago"],"monto": number,"referencia"?: string | null,"subtipo"?: Database["public"]['Enums']["subtipo_transferencia"] | null,"venta_id": string
                  }
                  Update: {
                    "id"?: string,"metodo"?: Database["public"]['Enums']["metodo_pago"],"monto"?: number,"referencia"?: string | null,"subtipo"?: Database["public"]['Enums']["subtipo_transferencia"] | null,"venta_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pagos_venta_id_fkey"
      columns: ["venta_id"]
isOneToOne: false
      referencedRelation: "ventas"
      referencedColumns: ["id"]
    }
                  ]
                },"perfiles": {
                  Row: {
                    "activo": boolean,"creado_en": string,"debe_cambiar_clave": boolean,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_usuario"],"usuario": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"creado_en"?: string,"debe_cambiar_clave"?: boolean,"id": string,"nombre": string,"rol"?: Database["public"]['Enums']["rol_usuario"],"usuario": string
                  }
                  Update: {
                    "activo"?: boolean,"creado_en"?: string,"debe_cambiar_clave"?: boolean,"id"?: string,"nombre"?: string,"rol"?: Database["public"]['Enums']["rol_usuario"],"usuario"?: string
                  }
                  Relationships: [
                    
                  ]
                },"productos": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"categoria": string,"creado_en": string,"existencias": number,"foto_path": string | null,"id": string,"nombre": string,"precio": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"categoria": string,"creado_en"?: string,"existencias"?: number,"foto_path"?: string | null,"id"?: string,"nombre": string,"precio": number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"categoria"?: string,"creado_en"?: string,"existencias"?: number,"foto_path"?: string | null,"id"?: string,"nombre"?: string,"precio"?: number
                  }
                  Relationships: [
                    
                  ]
                },"promociones": {
                  Row: {
                    "activa": boolean,"actualizada_en": string,"actualizada_por": string | null,"escala": Json | null,"lleva": number | null,"paga": number | null,"producto_id": string,"tipo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activa"?: boolean,"actualizada_en"?: string,"actualizada_por"?: string | null,"escala"?: Json | null,"lleva"?: number | null,"paga"?: number | null,"producto_id": string,"tipo": string
                  }
                  Update: {
                    "activa"?: boolean,"actualizada_en"?: string,"actualizada_por"?: string | null,"escala"?: Json | null,"lleva"?: number | null,"paga"?: number | null,"producto_id"?: string,"tipo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "promociones_actualizada_por_fkey"
      columns: ["actualizada_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "promociones_producto_id_fkey"
      columns: ["producto_id"]
isOneToOne: true
      referencedRelation: "productos"
      referencedColumns: ["id"]
    }
                  ]
                },"suscripciones_push": {
                  Row: {
                    "auth": string,"creada_en": string,"endpoint": string,"id": string,"p256dh": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"creada_en"?: string,"endpoint": string,"id"?: string,"p256dh": string,"usuario_id": string
                  }
                  Update: {
                    "auth"?: string,"creada_en"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "suscripciones_push_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"turnos": {
                  Row: {
                    "abierto_en": string,"base": number,"cerrado_en": string | null,"diferencia": number | null,"efectivo_contado": number | null,"efectivo_esperado": number | null,"estado": Database["public"]['Enums']["estado_turno"],"id": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "abierto_en"?: string,"base": number,"cerrado_en"?: string | null,"diferencia"?: number | null,"efectivo_contado"?: number | null,"efectivo_esperado"?: number | null,"estado"?: Database["public"]['Enums']["estado_turno"],"id"?: string,"usuario_id": string
                  }
                  Update: {
                    "abierto_en"?: string,"base"?: number,"cerrado_en"?: string | null,"diferencia"?: number | null,"efectivo_contado"?: number | null,"efectivo_esperado"?: number | null,"estado"?: Database["public"]['Enums']["estado_turno"],"id"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "turnos_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"venta_items": {
                  Row: {
                    "cantidad": number,"id": string,"nombre_producto": string,"precio_lista": number,"precio_unitario": number,"producto_id": string,"promocion": Json | null,"subtotal": number,"venta_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cantidad": number,"id"?: string,"nombre_producto": string,"precio_lista": number,"precio_unitario": number,"producto_id": string,"promocion"?: Json | null,"subtotal": number,"venta_id": string
                  }
                  Update: {
                    "cantidad"?: number,"id"?: string,"nombre_producto"?: string,"precio_lista"?: number,"precio_unitario"?: number,"producto_id"?: string,"promocion"?: Json | null,"subtotal"?: number,"venta_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venta_items_producto_id_fkey"
      columns: ["producto_id"]
isOneToOne: false
      referencedRelation: "productos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venta_items_venta_id_fkey"
      columns: ["venta_id"]
isOneToOne: false
      referencedRelation: "ventas"
      referencedColumns: ["id"]
    }
                  ]
                },"ventas": {
                  Row: {
                    "anulada_en": string | null,"anulada_por": string | null,"clave_idempotencia": string,"creada_en": string,"estado": Database["public"]['Enums']["estado_venta"],"id": string,"motivo_anulacion": string | null,"motivo_rechazo": string | null,"motivo_solicitud": string | null,"numero": number,"rechazada_en": string | null,"rechazada_por": string | null,"solicitada_en": string | null,"solicitada_por": string | null,"total": number,"turno_id": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulada_en"?: string | null,"anulada_por"?: string | null,"clave_idempotencia": string,"creada_en"?: string,"estado"?: Database["public"]['Enums']["estado_venta"],"id"?: string,"motivo_anulacion"?: string | null,"motivo_rechazo"?: string | null,"motivo_solicitud"?: string | null,"numero"?: never,"rechazada_en"?: string | null,"rechazada_por"?: string | null,"solicitada_en"?: string | null,"solicitada_por"?: string | null,"total": number,"turno_id": string,"usuario_id": string
                  }
                  Update: {
                    "anulada_en"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string,"creada_en"?: string,"estado"?: Database["public"]['Enums']["estado_venta"],"id"?: string,"motivo_anulacion"?: string | null,"motivo_rechazo"?: string | null,"motivo_solicitud"?: string | null,"numero"?: never,"rechazada_en"?: string | null,"rechazada_por"?: string | null,"solicitada_en"?: string | null,"solicitada_por"?: string | null,"total"?: number,"turno_id"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ventas_anulada_por_fkey"
      columns: ["anulada_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ventas_rechazada_por_fkey"
      columns: ["rechazada_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ventas_solicitada_por_fkey"
      columns: ["solicitada_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ventas_turno_id_fkey"
      columns: ["turno_id"]
isOneToOne: false
      referencedRelation: "turnos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ventas_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "abrir_turno":
{ Args: { "p_base": number }; Returns: {
              "abierto_en": string,
"base": number,
"cerrado_en": string | null,
"diferencia": number | null,
"efectivo_contado": number | null,
"efectivo_esperado": number | null,
"estado": Database["public"]['Enums']["estado_turno"],
"id": string,
"usuario_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "turnos"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_actualizar_perfil":
{ Args: { "p_activo"?: boolean,"p_actor": string,"p_id": string,"p_nombre"?: string,"p_rol"?: Database["public"]['Enums']["rol_usuario"] }; Returns: {
              "activo": boolean,
"creado_en": string,
"debe_cambiar_clave": boolean,
"id": string,
"nombre": string,
"rol": Database["public"]['Enums']["rol_usuario"],
"usuario": string
            }
                          SetofOptions: {
        from: "*"
        to: "perfiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_marcar_clave":
{ Args: { "p_accion": string,"p_actor": string,"p_debe_cambiar": boolean,"p_id": string }; Returns: {
              "activo": boolean,
"creado_en": string,
"debe_cambiar_clave": boolean,
"id": string,
"nombre": string,
"rol": Database["public"]['Enums']["rol_usuario"],
"usuario": string
            }
                          SetofOptions: {
        from: "*"
        to: "perfiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"ajustar_existencias":
{ Args: { "p_conteo": number,"p_motivo": string,"p_producto_id": string }; Returns: Json
                           },
"ajustes_vigentes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"anular_venta":
{ Args: { "p_motivo": string,"p_venta_id": string }; Returns: {
              "anulada_en": string | null,
"anulada_por": string | null,
"clave_idempotencia": string,
"creada_en": string,
"estado": Database["public"]['Enums']["estado_venta"],
"id": string,
"motivo_anulacion": string | null,
"motivo_rechazo": string | null,
"motivo_solicitud": string | null,
"numero": number,
"rechazada_en": string | null,
"rechazada_por": string | null,
"solicitada_en": string | null,
"solicitada_por": string | null,
"total": number,
"turno_id": string,
"usuario_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "ventas"
        isOneToOne: true
        isSetofReturn: false
      } },
"bandeja_pendientes":
{ Args: Record<PropertyKey, never>; Returns: {
              "creado_en": string,"id": string,"metodo": Database["public"]['Enums']["metodo_pago"],"monto": number,"numero_venta": number,"soporte_path": string,"texto": string,"tipo": string,"turno_estado": Database["public"]['Enums']["estado_turno"],"turno_id": string,"usuario_nombre": string
            }[]
                           },
"borrar_suscripcion_push":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"cambiar_ajustes":
{ Args: { "p_permitir_aumento": boolean }; Returns: Json
                           },
"cerrar_turno":
{ Args: { "p_contado": number,"p_turno_id": string }; Returns: Json
                           },
"contar_notificaciones":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"contar_pendientes":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"guardar_promocion":
{ Args: { "p_activa": boolean,"p_escala": Json,"p_lleva": number,"p_paga": number,"p_producto_id": string,"p_tipo": string }; Returns: {
              "activa": boolean,
"actualizada_en": string,
"actualizada_por": string | null,
"escala": Json | null,
"lleva": number | null,
"paga": number | null,
"producto_id": string,
"tipo": string
            }
                          SetofOptions: {
        from: "*"
        to: "promociones"
        isOneToOne: true
        isSetofReturn: false
      } },
"guardar_suscripcion_push":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"marcar_notificaciones_leidas":
{ Args: { "p_ids"?: (string)[] }; Returns: number
                           },
"mis_notificaciones":
{ Args: { "p_limite"?: number }; Returns: Json
                           },
"notificacion":
{ Args: { "p_id": string }; Returns: Json
                           },
"quitar_promocion":
{ Args: { "p_producto_id": string }; Returns: undefined
                           },
"registrar_entrada":
{ Args: { "p_cantidad": number,"p_nota"?: string,"p_producto_id": string }; Returns: Json
                           },
"registrar_movimiento":
{ Args: { "p_concepto": string,"p_metodo": Database["public"]['Enums']["metodo_pago"],"p_monto": number,"p_soporte_path"?: string,"p_tipo": Database["public"]['Enums']["tipo_movimiento"],"p_venta_devuelta_id"?: string }; Returns: {
              "concepto": string,
"creado_en": string,
"estado": Database["public"]['Enums']["estado_movimiento"],
"id": string,
"metodo": Database["public"]['Enums']["metodo_pago"],
"monto": number,
"motivo_rechazo": string | null,
"registrado_por": string,
"revisado_en": string | null,
"revisado_por": string | null,
"soporte_path": string | null,
"tipo": Database["public"]['Enums']["tipo_movimiento"],
"turno_id": string,
"venta_devuelta_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "movimientos"
        isOneToOne: true
        isSetofReturn: false
      } },
"registrar_venta":
{ Args: { "p_clave": string,"p_items": Json,"p_pagos": Json }; Returns: Json
                           },
"reporte_inventario_movimientos":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: {
              "cantidad": number,"creado_en": string,"existencias_despues": number,"nota": string,"producto": string,"tipo": Database["public"]['Enums']["tipo_mov_inventario"],"usuario": string,"venta_numero": number
            }[]
                           },
"reporte_tablero":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"resolver_anulacion":
{ Args: { "p_aprobar": boolean,"p_motivo_rechazo"?: string,"p_venta_id": string }; Returns: {
              "anulada_en": string | null,
"anulada_por": string | null,
"clave_idempotencia": string,
"creada_en": string,
"estado": Database["public"]['Enums']["estado_venta"],
"id": string,
"motivo_anulacion": string | null,
"motivo_rechazo": string | null,
"motivo_solicitud": string | null,
"numero": number,
"rechazada_en": string | null,
"rechazada_por": string | null,
"solicitada_en": string | null,
"solicitada_por": string | null,
"total": number,
"turno_id": string,
"usuario_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "ventas"
        isOneToOne: true
        isSetofReturn: false
      } },
"resumen_turno":
{ Args: { "p_turno_id": string }; Returns: Json
                           },
"revisar_movimiento":
{ Args: { "p_aprobar": boolean,"p_motivo"?: string,"p_movimiento_id": string }; Returns: {
              "concepto": string,
"creado_en": string,
"estado": Database["public"]['Enums']["estado_movimiento"],
"id": string,
"metodo": Database["public"]['Enums']["metodo_pago"],
"monto": number,
"motivo_rechazo": string | null,
"registrado_por": string,
"revisado_en": string | null,
"revisado_por": string | null,
"soporte_path": string | null,
"tipo": Database["public"]['Enums']["tipo_movimiento"],
"turno_id": string,
"venta_devuelta_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "movimientos"
        isOneToOne: true
        isSetofReturn: false
      } },
"solicitar_anulacion":
{ Args: { "p_motivo": string,"p_venta_id": string }; Returns: {
              "anulada_en": string | null,
"anulada_por": string | null,
"clave_idempotencia": string,
"creada_en": string,
"estado": Database["public"]['Enums']["estado_venta"],
"id": string,
"motivo_anulacion": string | null,
"motivo_rechazo": string | null,
"motivo_solicitud": string | null,
"numero": number,
"rechazada_en": string | null,
"rechazada_por": string | null,
"solicitada_en": string | null,
"solicitada_por": string | null,
"total": number,
"turno_id": string,
"usuario_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "ventas"
        isOneToOne: true
        isSetofReturn: false
      } },
"turno_actual":
{ Args: Record<PropertyKey, never>; Returns: {
              "abierto_en": string,
"base": number,
"cerrado_en": string | null,
"diferencia": number | null,
"efectivo_contado": number | null,
"efectivo_esperado": number | null,
"estado": Database["public"]['Enums']["estado_turno"],
"id": string,
"usuario_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "turnos"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "estado_movimiento": "pendiente"|"aprobado"|"rechazado","estado_turno": "abierto"|"cerrado_pendiente"|"cerrado","estado_venta": "activa"|"anulacion_solicitada"|"anulada","metodo_pago": "efectivo"|"transferencia"|"datafono","rol_usuario": "cajero"|"admin"|"superadmin","subtipo_transferencia": "nequi"|"daviplata"|"bancolombia"|"otro","tipo_mov_inventario": "entrada"|"ajuste"|"venta"|"anulacion","tipo_movimiento": "ingreso"|"egreso"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "estado_movimiento": ["pendiente", "aprobado", "rechazado"],"estado_turno": ["abierto", "cerrado_pendiente", "cerrado"],"estado_venta": ["activa", "anulacion_solicitada", "anulada"],"metodo_pago": ["efectivo", "transferencia", "datafono"],"rol_usuario": ["cajero", "admin", "superadmin"],"subtipo_transferencia": ["nequi", "daviplata", "bancolombia", "otro"],"tipo_mov_inventario": ["entrada", "ajuste", "venta", "anulacion"],"tipo_movimiento": ["ingreso", "egreso"]
          }
        }
} as const
