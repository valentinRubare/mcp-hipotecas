"""Cálculos hipotecarios: cuota, gastos, viabilidad y comparación de ofertas.

Todas las cifras son estimaciones orientativas para ayudar al intermediario;
la decisión final depende de cada banco, la tasación y el perfil del cliente.
"""

from .config import clave_comunidad

TIPOS = ("fijo", "variable", "mixto")


def _r(x: float) -> float:
    return round(x, 2)


# ---------- Sistema francés ----------

def cuota_mensual(capital: float, tin_anual_pct: float, plazo_meses: int) -> float:
    if capital <= 0:
        return 0.0
    r = tin_anual_pct / 100 / 12
    if r == 0:
        return capital / plazo_meses
    return capital * r / (1 - (1 + r) ** -plazo_meses)


def capital_pendiente(capital: float, tin_anual_pct: float, plazo_meses: int, meses_pagados: int) -> float:
    r = tin_anual_pct / 100 / 12
    if r == 0:
        return capital * (1 - meses_pagados / plazo_meses)
    c = cuota_mensual(capital, tin_anual_pct, plazo_meses)
    k = meses_pagados
    return capital * (1 + r) ** k - c * ((1 + r) ** k - 1) / r


def capital_maximo(cuota: float, tin_anual_pct: float, plazo_meses: int) -> float:
    """Capital que se puede pedir para que la cuota no supere 'cuota'."""
    if cuota <= 0:
        return 0.0
    r = tin_anual_pct / 100 / 12
    if r == 0:
        return cuota * plazo_meses
    return cuota * (1 - (1 + r) ** -plazo_meses) / r


def simular_prestamo(
    capital: float,
    plazo_anios: int,
    tipo: str,
    euribor: float,
    tin: float | None = None,
    diferencial: float | None = None,
    anios_fijos: int | None = None,
) -> dict:
    """Simula un préstamo fijo, variable (Euríbor + diferencial) o mixto."""
    if capital <= 0:
        raise ValueError("El capital tiene que ser mayor que 0.")
    if not 1 <= plazo_anios <= 40:
        raise ValueError("El plazo tiene que estar entre 1 y 40 años.")
    if tipo not in TIPOS:
        raise ValueError(f"Tipo '{tipo}' no válido. Opciones: {', '.join(TIPOS)}")

    n = plazo_anios * 12
    tramos: list[dict] = []
    nota = None

    if tipo == "fijo":
        if tin is None:
            raise ValueError("Para un tipo fijo indicá el TIN.")
        c = cuota_mensual(capital, tin, n)
        tramos.append({"desde_mes": 1, "hasta_mes": n, "tin": tin, "cuota": _r(c)})
        total = c * n

    elif tipo == "variable":
        if diferencial is None:
            raise ValueError("Para un tipo variable indicá el diferencial sobre el Euríbor.")
        tin_v = euribor + diferencial
        c = cuota_mensual(capital, tin_v, n)
        tramos.append({"desde_mes": 1, "hasta_mes": n, "tin": _r(tin_v), "cuota": _r(c)})
        total = c * n
        nota = f"Supone el Euríbor constante en {euribor}% durante todo el préstamo."

    else:  # mixto
        if tin is None or diferencial is None or not anios_fijos:
            raise ValueError("Para un tipo mixto indicá TIN del tramo fijo, años fijos y diferencial.")
        if anios_fijos >= plazo_anios:
            raise ValueError("Los años fijos tienen que ser menos que el plazo total.")
        m1 = anios_fijos * 12
        c1 = cuota_mensual(capital, tin, n)
        pendiente = capital_pendiente(capital, tin, n, m1)
        tin_v = euribor + diferencial
        c2 = cuota_mensual(pendiente, tin_v, n - m1)
        tramos.append({"desde_mes": 1, "hasta_mes": m1, "tin": tin, "cuota": _r(c1)})
        tramos.append({"desde_mes": m1 + 1, "hasta_mes": n, "tin": _r(tin_v), "cuota": _r(c2)})
        total = c1 * m1 + c2 * (n - m1)
        nota = f"El tramo variable supone el Euríbor constante en {euribor}%."

    resultado = {
        "capital": _r(capital),
        "plazo_anios": plazo_anios,
        "tipo": tipo,
        "cuota_inicial": tramos[0]["cuota"],
        "tramos": tramos,
        "total_pagado": _r(total),
        "total_intereses": _r(total - capital),
    }
    if nota:
        resultado["nota"] = nota
    return resultado


# ---------- Gastos de compraventa ----------

def gastos_compraventa(precio: float, comunidad: str, tipo_vivienda: str, config: dict) -> dict:
    if precio <= 0:
        raise ValueError("El precio tiene que ser mayor que 0.")
    imp = config["impuestos"]
    clave = clave_comunidad(comunidad, config)

    if tipo_vivienda == "segunda_mano":
        pct = imp["itp"][clave]
        impuestos = {f"ITP ({pct * 100:g}%)": _r(precio * pct)}
    elif tipo_vivienda == "obra_nueva":
        impuestos = {
            f"IVA ({imp['iva_vivienda_nueva'] * 100:g}%)": _r(precio * imp["iva_vivienda_nueva"]),
            f"AJD ({imp['ajd_obra_nueva'] * 100:g}%)": _r(precio * imp["ajd_obra_nueva"]),
        }
    else:
        raise ValueError("tipo_vivienda tiene que ser 'segunda_mano' u 'obra_nueva'.")

    otros = {k: v for k, v in config["gastos_compraventa"].items() if not k.startswith("_")}
    total = sum(impuestos.values()) + sum(otros.values())
    return {
        "precio": _r(precio),
        "comunidad": clave,
        "tipo_vivienda": tipo_vivienda,
        "impuestos": impuestos,
        "otros_gastos": otros,
        "total_gastos": _r(total),
        "porcentaje_sobre_precio": round(total / precio * 100, 2),
        "aviso": "Estimación orientativa. Los tipos de ITP pueden tener reducciones según el perfil.",
    }


# ---------- Estudio de viabilidad ----------

def estudio_viabilidad(
    ingresos_netos_mensuales: float,
    precio: float,
    ahorros: float,
    comunidad: str,
    config: dict,
    deudas_mensuales: float = 0,
    tipo_vivienda: str = "segunda_mano",
    uso: str = "vivienda_habitual",
    plazo_anios: int = 30,
    tin: float | None = None,
    edad_mayor_titular: int | None = None,
    perfil: str | None = None,
) -> dict:
    if ingresos_netos_mensuales <= 0:
        raise ValueError("Los ingresos netos mensuales tienen que ser mayores que 0.")
    lim = config["limites"]
    if uso not in lim["ltv_max"]:
        raise ValueError(f"Uso no válido. Opciones: {', '.join(lim['ltv_max'])}")
    if not 1 <= plazo_anios <= lim["plazo_max_anios"]:
        raise ValueError(f"El plazo tiene que estar entre 1 y {lim['plazo_max_anios']} años.")

    tin = config["tin_referencia_fijo"] if tin is None else tin
    n = plazo_anios * 12
    gastos = gastos_compraventa(precio, comunidad, tipo_vivienda, config)
    total_necesario = precio + gastos["total_gastos"]
    hipoteca = max(0.0, total_necesario - ahorros)
    ltv = hipoteca / precio
    ltv_max = lim["ltv_max"][uso]
    cuota = cuota_mensual(hipoteca, tin, n)
    ratio = (cuota + deudas_mensuales) / ingresos_netos_mensuales
    ratio_max = lim["ratio_endeudamiento_max"]

    criterios = [
        {
            "criterio": "Financiación sobre el precio (LTV)",
            "valor": f"{ltv * 100:.1f}%",
            "limite": f"{ltv_max * 100:.0f}%",
            "ok": ltv <= ltv_max,
        },
        {
            "criterio": "Ratio de endeudamiento",
            "valor": f"{ratio * 100:.1f}%",
            "limite": f"{ratio_max * 100:.0f}%",
            "ok": ratio <= ratio_max,
        },
    ]
    if edad_mayor_titular is not None:
        edad_fin = edad_mayor_titular + plazo_anios
        criterios.append({
            "criterio": "Edad al terminar el préstamo",
            "valor": edad_fin,
            "limite": lim["edad_max_fin_prestamo"],
            "ok": edad_fin <= lim["edad_max_fin_prestamo"],
        })

    sugerencias = []
    ahorro_minimo = gastos["total_gastos"] + precio * (1 - ltv_max)
    if ltv > ltv_max:
        sugerencias.append(
            f"Faltan unos {ahorro_minimo - ahorros:,.0f} € de ahorro para no superar el "
            f"{ltv_max * 100:.0f}% de financiación (ahorro mínimo: {ahorro_minimo:,.0f} €)."
        )
    if ratio > ratio_max:
        ingresos_min = (cuota + deudas_mensuales) / ratio_max
        sugerencias.append(
            f"Con esta cuota harían falta unos {ingresos_min:,.0f} € netos al mes, "
            f"o bajar el precio, ampliar el plazo o cancelar otras deudas."
        )
    if edad_mayor_titular is not None and not criterios[-1]["ok"]:
        plazo_ok = lim["edad_max_fin_prestamo"] - edad_mayor_titular
        sugerencias.append(f"Por edad, el plazo máximo sería de unos {plazo_ok} años.")

    cuota_max = ingresos_netos_mensuales * ratio_max - deudas_mensuales
    hipoteca_max_ingresos = capital_maximo(cuota_max, tin, n)

    bancos = []
    for b in config.get("bancos", []):
        encaja = ltv <= b["ltv_max"] and ratio <= b["ratio_max"]
        if perfil:
            encaja = encaja and perfil in b["acepta"]
        if encaja:
            bancos.append(b["nombre"])

    viable = all(c["ok"] for c in criterios)
    return {
        "veredicto": "viable" if viable else "no viable con los datos actuales",
        "hipoteca_necesaria": _r(hipoteca),
        "cuota_estimada": _r(cuota),
        "tin_usado": tin,
        "plazo_anios": plazo_anios,
        "gastos_compraventa": gastos["total_gastos"],
        "total_operacion": _r(total_necesario),
        "aportacion_cliente": _r(min(ahorros, total_necesario)),
        "ahorro_minimo_recomendado": _r(ahorro_minimo),
        "hipoteca_maxima_por_ingresos": _r(hipoteca_max_ingresos),
        "criterios": criterios,
        "sugerencias": sugerencias,
        "bancos_que_encajan": bancos,
        "aviso": "Estimación orientativa: la aprobación depende de cada banco, la tasación y el perfil completo.",
    }


# ---------- Comparación de ofertas ----------

def comparar_ofertas(ofertas: list[dict], euribor: float) -> dict:
    """Compara ofertas por coste total (intereses + comisiones + vinculaciones)."""
    if not ofertas:
        raise ValueError("No hay ofertas para comparar.")
    filas = []
    for o in ofertas:
        sim = simular_prestamo(
            o["importe"], o["plazo_anios"], o["tipo"], euribor,
            tin=o.get("tin"), diferencial=o.get("diferencial"), anios_fijos=o.get("anios_fijos"),
        )
        vinculaciones = (o.get("coste_vinculaciones_anual") or 0) * o["plazo_anios"]
        comision = o.get("comision_apertura") or 0
        coste_total = sim["total_intereses"] + vinculaciones + comision
        fila = {
            "banco": o["banco"],
            "tipo": o["tipo"],
            "cuota_inicial": sim["cuota_inicial"],
            "tramos": sim["tramos"],
            "intereses": sim["total_intereses"],
            "comision_apertura": _r(comision),
            "coste_vinculaciones": _r(vinculaciones),
            "coste_total": _r(coste_total),
        }
        rebaja = o.get("rebaja_bonificaciones") or 0
        if rebaja > 0:
            sin_bonif = simular_prestamo(
                o["importe"], o["plazo_anios"], o["tipo"], euribor,
                tin=None if o.get("tin") is None else o["tin"] + rebaja,
                diferencial=None if o.get("diferencial") is None else o["diferencial"] + rebaja,
                anios_fijos=o.get("anios_fijos"),
            )
            ahorro = sin_bonif["total_intereses"] - sim["total_intereses"] - vinculaciones
            fila["bonificaciones"] = {
                "ahorro_en_intereses": _r(sin_bonif["total_intereses"] - sim["total_intereses"]),
                "coste_vinculaciones": _r(vinculaciones),
                "ahorro_neto": _r(ahorro),
                "compensa": ahorro > 0,
            }
        filas.append(fila)

    filas.sort(key=lambda f: f["coste_total"])
    for i, f in enumerate(filas, 1):
        f["ranking"] = i
    return {
        "mejor_oferta": filas[0]["banco"],
        "ofertas": filas,
        "euribor_usado": euribor,
        "aviso": "En tramos variables se supone el Euríbor constante. Revisá siempre la FEIN de cada banco.",
    }
