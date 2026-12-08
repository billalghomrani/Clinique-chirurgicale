import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  taille?: 'normale' | 'petite'
}

export default function Button({ variant = 'secondary', taille = 'normale', className, type, ...reste }: Props) {
  const classes = ['btn', `btn-${variant}`, taille === 'petite' ? 'btn-petit' : '', className ?? '']
  return <button type={type ?? 'button'} className={classes.filter(Boolean).join(' ')} {...reste} />
}
