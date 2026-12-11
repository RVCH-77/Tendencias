import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'
import { Segmented } from '../components/ui.jsx'
import AdminRequests from './AdminRequests.jsx'
import AdminRoles from './AdminRoles.jsx'
import AdminUsers from './AdminUsers.jsx'

// Panel de administración: usuarios y solicitudes de cuenta (permiso usuarios.ver; cambiar
// exige usuarios.administrar) y roles con sus permisos (roles.administrar). Cada pestaña aparece
// solo si el rol la permite; lo que de verdad protege es el servidor (routes/index.js).
//
// Cada pestaña tiene su dirección: #/admin/usuarios, #/admin/solicitudes, #/admin/roles.
// #/admin (o una pestaña que no existe o que el rol no permite) lleva a la primera disponible.
// `pending`: solicitudes que esperan revisión (lo calcula App.jsx, que también lo muestra en el menú).
export default function AdminView({ user, pending = 0 }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const seeUsers = user.permissions.includes('usuarios.ver')
  const tabs = [
    seeUsers && { value: 'usuarios', label: 'Usuarios' },
    seeUsers && { value: 'solicitudes', label: pending ? `Solicitudes (${pending})` : 'Solicitudes' },
    user.permissions.includes('roles.administrar') && { value: 'roles', label: 'Roles' },
  ].filter(Boolean)
  const asked = pathname.split('/')[2]
  const tab = tabs.some((t) => t.value === asked) ? asked : tabs[0]?.value

  useEffect(() => {
    if (tab && asked !== tab) navigate(`/admin/${tab}`, { replace: true })
  }, [asked, navigate, tab])

  return (
    <div className="page">
      <PageHeader title="Administración">{tabs.length > 1 && <Segmented options={tabs} value={tab} onChange={(t) => navigate(`/admin/${t}`)} />}</PageHeader>
      {tab === 'usuarios' && <AdminUsers />}
      {tab === 'solicitudes' && <AdminRequests />}
      {tab === 'roles' && <AdminRoles />}
    </div>
  )
}
